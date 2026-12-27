#!/usr/bin/env python3
"""
WhatisThis Knowledge Model
==========================

A real, retrieval-grounded knowledge model over the WhatisThis program's own
knowledge base. This is NOT a trained neural LLM -- it is a BM25 lexical
retrieval engine plus an extractive answer composer, grounded entirely in the
markdown knowledge base that documents the WhatisThis program.

Why this shape: a trained LLM needs a GPU cluster and weeks. What actually
makes a "knowledge model" useful here is grounding answers in the real,
maintained knowledge base instead of hallucinating. BM25 works offline, needs
no downloads, and is deterministic and verifiable -- every answer cites the
file and line it came from.

Usage:
    from knowledge_model import KnowledgeModel
    km = KnowledgeModel(r"C:\\Users\\User\\whatisthis-knowledge")
    hits = km.search("how does the single master key work", top_k=5)
    answer = km.answer("how does the single master key work")

CLI:
    python knowledge_model.py index          # build + persist index
    python knowledge_model.py query "text"   # search
    python knowledge_model.py ask "question" # extractive answer with citations
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import hashlib
from collections import Counter, defaultdict
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# --- Tokenizer ----------------------------------------------------------------
# Keep it simple and robust: lowercase, split on non-alphanumerics, keep tokens
# of length >= 2, and additionally split snake_case / camelCase so that
# "api_key" and "apiKey" both index as ["api", "key"].
_WORD = re.compile(r"[a-z0-9_]+", re.IGNORECASE)
_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


def tokenize(text: str) -> List[str]:
    if not text:
        return []
    text = _CAMEL.sub(" ", text)
    tokens: List[str] = []
    for m in _WORD.finditer(text):
        raw = m.group(0).lower()
        for part in re.split(r"[_]+", raw):
            if len(part) >= 2:
                tokens.append(part)
    return tokens


# --- Document model -----------------------------------------------------------
@dataclass
class Chunk:
    """One indexable span of text: a paragraph within a file."""
    doc_id: str          # file path relative to KB root
    chunk_id: str        # doc_id#startline
    start_line: int
    end_line: int
    text: str
    heading: str         # nearest markdown heading above the chunk
    tokens: List[str] = field(default_factory=list)


@dataclass
class Hit:
    doc_id: str
    chunk_id: str
    score: float
    start_line: int
    end_line: int
    heading: str
    snippet: str


# --- BM25 index ---------------------------------------------------------------
class BM25Index:
    def __init__(self, k1: float = 1.5, b: float = 0.75):
        self.k1 = k1
        self.b = b
        self.chunks: List[Chunk] = []
        self.tf: List[Counter] = []
        self.doc_len: List[int] = []
        self.avgdl: float = 0.0
        self.df: Counter = Counter()
        self.N: int = 0

    def build(self, chunks: List[Chunk]) -> None:
        self.chunks = chunks
        self.tf = []
        self.doc_len = []
        self.df = Counter()
        for c in chunks:
            tf = Counter(c.tokens)
            self.tf.append(tf)
            self.doc_len.append(sum(tf.values()))
            for term in tf:
                self.df[term] += 1
        self.N = len(chunks)
        self.avgdl = (sum(self.doc_len) / self.N) if self.N else 0.0

    def search(self, query: str, top_k: int = 5) -> List[Hit]:
        if not self.N:
            return []
        q_terms = tokenize(query)
        if not q_terms:
            return []
        scores = [0.0] * self.N
        for term in set(q_terms):
            df = self.df.get(term, 0)
            if df == 0:
                continue
            idf = math.log(1 + (self.N - df + 0.5) / (df + 0.5))
            for i, tf in enumerate(self.tf):
                f = tf.get(term, 0)
                if f == 0:
                    continue
                    # BM25 formula
                dl = self.doc_len[i]
                denom = f + self.k1 * (1 - self.b + self.b * dl / (self.avgdl or 1))
                scores[i] += idf * (f * (self.k1 + 1)) / denom
        ranked = sorted(range(self.N), key=lambda i: scores[i], reverse=True)
        hits: List[Hit] = []
        for i in ranked[:top_k]:
            if scores[i] <= 0:
                break
            c = self.chunks[i]
            snippet = c.text.strip()
            if len(snippet) > 600:
                snippet = snippet[:600] + " ..."
            hits.append(Hit(
                doc_id=c.doc_id, chunk_id=c.chunk_id, score=round(scores[i], 4),
                start_line=c.start_line, end_line=c.end_line,
                heading=c.heading, snippet=snippet,
            ))
        return hits

    # --- persistence ---------------------------------------------------------
    def save(self, path: Path) -> None:
        data = {
            "k1": self.k1, "b": self.b, "avgdl": self.avgdl, "N": self.N,
            "chunks": [asdict(c) for c in self.chunks],
            "df": dict(self.df),
        }
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> "BM25Index":
        data = json.loads(path.read_text(encoding="utf-8"))
        idx = cls(k1=data["k1"], b=data["b"])
        idx.chunks = [Chunk(**c) for c in data["chunks"]]
        idx.df = Counter(data["df"])
        idx.N = data["N"]
        idx.avgdl = data["avgdl"]
        idx.tf = [Counter(c.tokens) for c in idx.chunks]
        idx.doc_len = [sum(c.tokens.values()) for c in idx.tf]
        return idx


# --- Knowledge model ----------------------------------------------------------
class KnowledgeModel:
    """Grounded knowledge model over the WhatisThis markdown knowledge base."""

    CHUNK_MAX_CHARS = 1400   # ~paragraph target size

    def __init__(self, kb_root: str | Path, index_path: str | Path | None = None):
        self.kb_root = Path(kb_root)
        self.index_path = Path(index_path) if index_path else (self.kb_root / ".whatisthis_index.json")
        self.index = BM25Index()
        self._loaded = False

    # --- indexing ------------------------------------------------------------
    def _iter_md_files(self) -> List[Path]:
        return sorted(p for p in self.kb_root.rglob("*.md") if ".whatisthis_index" not in p.name)

    @staticmethod
    def _split_paragraphs(text: str) -> List[Tuple[int, int, str, str]]:
        """Yield (start_line, end_line, heading, text) per paragraph block."""
        lines = text.splitlines()
        out = []
        cur_start = 0
        cur: List[str] = []
        heading = ""

        def flush(end_line: int):
            if cur:
                block = "\n".join(cur).strip()
                if block:
                    out.append((cur_start + 1, end_line, heading, block))

        for i, line in enumerate(lines):
            m = re.match(r"^\s{0,3}(#{1,6})\s+(.*)", line)
            if m:
                flush(i)
                cur = []
                cur_start = i
                heading = m.group(2).strip()
                continue
            if line.strip() == "":
                flush(i)
                cur = []
                cur_start = i + 1
                continue
            if not cur:
                cur_start = i
            cur.append(line)
        flush(len(lines))
        return out

    def build_index(self) -> int:
        chunks: List[Chunk] = []
        for p in self._iter_md_files():
            rel = str(p.relative_to(self.kb_root))
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue
            for start, end, heading, block in self._split_paragraphs(text):
                # split oversized paragraphs at sentence boundaries
                pieces = self._chunk_text(block)
                off = start
                for piece in pieces:
                    nlines = max(1, piece.count("\n") + 1)
                    chunks.append(Chunk(
                        doc_id=rel,
                        chunk_id=f"{rel}#{off}",
                        start_line=off,
                        end_line=min(end, off + nlines - 1),
                        heading=heading,
                        text=piece,
                        tokens=tokenize(piece),
                    ))
                    off += nlines
        self.index.build(chunks)
        self.index.save(self.index_path)
        self._loaded = True
        return len(chunks)

    def _chunk_text(self, text: str) -> List[str]:
        if len(text) <= self.CHUNK_MAX_CHARS:
            return [text]
        # split on sentence-ish boundaries, pack up to CHUNK_MAX_CHARS
        parts = re.split(r"(?<=[.!?])\s+|\n(?=\S)", text)
        pieces, buf = [], ""
        for part in parts:
            if len(buf) + len(part) + 1 > self.CHUNK_MAX_CHARS and buf:
                pieces.append(buf.strip())
                buf = part
            else:
                buf = (buf + " " + part).strip()
        if buf.strip():
            pieces.append(buf.strip())
        return pieces or [text]

    def load(self) -> bool:
        if self.index_path.exists():
            try:
                self.index = BM25Index.load(self.index_path)
                self._loaded = True
                return True
            except Exception:
                pass
        n = self.build_index()
        return n > 0

    def _ensure(self):
        if not self._loaded:
            self.load()

    # --- query ---------------------------------------------------------------
    def search(self, query: str, top_k: int = 5) -> List[Hit]:
        self._ensure()
        return self.index.search(query, top_k=top_k)

    def answer(self, query: str, top_k: int = 4) -> Dict:
        """Compose an extractive answer grounded in the top hits, with citations."""
        hits = self.search(query, top_k=top_k)
        if not hits:
            return {
                "answer": "No matching knowledge found in the WhatisThis knowledge base.",
                "citations": [],
                "confidence": 0.0,
            }
        # extractive: pull the highest-scoring sentences across hits that overlap
        # the query terms most.
        q_terms = set(tokenize(query))
        sentences = []
        for h in hits:
            for sent in re.split(r"(?<=[.!?])\s+", h.snippet):
                st = set(tokenize(sent))
                if not st:
                    continue
                overlap = len(q_terms & st) / (len(q_terms) or 1)
                if overlap > 0:
                    sentences.append((overlap, sent.strip(), h))
        sentences.sort(key=lambda x: x[0], reverse=True)
        seen = set()
        picked = []
        for ov, sent, h in sentences:
            key = sent.lower()[:80]
            if key in seen:
                continue
            seen.add(key)
            picked.append((sent, h))
            if len(picked) >= 4:
                break
        if not picked:
            # fall back to top hit snippet head
            picked = [(hits[0].snippet, hits[0])]
        body = " ".join(s for s, _ in picked)
        citations = [
            {"doc": h.doc_id, "lines": f"{h.start_line}-{h.end_line}", "heading": h.heading, "score": h.score}
            for h in hits
        ]
        conf = min(1.0, hits[0].score / 20.0)
        return {"answer": body, "citations": citations, "confidence": round(conf, 3)}


# --- CLI ----------------------------------------------------------------------
def main(argv: List[str]) -> int:
    kb = os.environ.get("WHATISTHIS_KB", r"C:\Users\User\whatisthis-knowledge")
    km = KnowledgeModel(kb)
    if len(argv) < 2:
        print("commands: index | query <q> | ask <q>")
        return 1
    cmd = argv[1]
    if cmd == "index":
        n = km.build_index()
        print(f"indexed {n} chunks from {kb}")
        return 0
    q = " ".join(argv[2:])
    if cmd == "query":
        for h in km.search(q, top_k=6):
            print(f"[{h.score}] {h.doc_id}:{h.start_line}-{h.end_line}  {h.heading}")
        return 0
    if cmd == "ask":
        r = km.answer(q)
        print("ANSWER:", r["answer"])
        print("CONFIDENCE:", r["confidence"])
        print("CITATIONS:")
        for c in r["citations"]:
            print(f"  - {c['doc']}:{c['lines']}  {c['heading']}")
        return 0
    print(f"unknown command: {cmd}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
