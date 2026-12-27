#!/usr/bin/env python3
"""
WhatisThis Model — v1
=====================

The WhatisThis program's own knowledge model. Retrieval-grounded: it answers
from the maintained markdown knowledge base of the WhatisThis program, with a
real BM25 index, relevance-filtered answer composition, and citations down to
the file and line.

This is a retrieval + extractive model, NOT a trained neural LLM. It is honest
about that: every answer is assembled from sentences that actually exist in the
knowledge base, and every one carries a citation you can open. Its job is to be
the grounded, verifiable half of a RAG pair -- an LLM generator can sit on top
and use `context()` as its grounding, so it stops hallucinating program facts.

Improvements over the first prototype:
  - Relevance-filtered composition: sentences with weak query overlap are
    dropped instead of leaking in (the earlier model let unrelated paragraphs
    through, e.g. an usbip package note under an installer query).
  - Chunk-first ordering: the top BM25 chunk's sentences win ties.
  - A single coherent paragraph answer, not a bag of stitched snippets.
  - `context()` returns a clean grounding block for an LLM to consume.

Run standalone:
    python whatis_model.py index          # build the index
    python whatis_model.py ask "question" # answer with citations
    python whatis_model.py serve --port 8090
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
from collections import Counter
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# --- Tokenizer ----------------------------------------------------------------
_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
_WORD = re.compile(r"[a-z0-9_]+", re.IGNORECASE)


def tokenize(text: str) -> List[str]:
    if not text:
        return []
    text = _CAMEL.sub(" ", text)
    out: List[str] = []
    for m in _WORD.finditer(text):
        for part in re.split(r"[_]+", m.group(0).lower()):
            if len(part) >= 2:
                out.append(part)
    return out


_STOP = set("""the a an and or of to in on for is are was were be been it this that with as by
from at we you i our your not no yes can could should would will just then than there here
each other same all any some one two three new now also into over under up down out if""".split())


def content_terms(text: str) -> set:
    """Distinct content-carrying terms (stopwords removed) for overlap scoring."""
    return {t for t in tokenize(text) if t not in _STOP}


# --- Data models --------------------------------------------------------------
@dataclass
class Chunk:
    doc_id: str
    chunk_id: str
    start_line: int
    end_line: int
    heading: str
    text: str
    tokens: List[str] = field(default_factory=list)


@dataclass
class Hit:
    doc_id: str
    chunk_id: str
    score: float
    start_line: int
    end_line: int
    heading: str
    text: str


# --- BM25 ---------------------------------------------------------------------
class BM25:
    def __init__(self, k1: float = 1.5, b: float = 0.75):
        self.k1, self.b = k1, b
        self.chunks: List[Chunk] = []
        self.tf: List[Counter] = []
        self.dl: List[int] = []
        self.df: Counter = Counter()
        self.N = 0
        self.avgdl = 0.0

    def build(self, chunks: List[Chunk]) -> None:
        self.chunks = chunks
        self.tf, self.dl, self.df = [], [], Counter()
        for c in chunks:
            tf = Counter(c.tokens)
            self.tf.append(tf)
            self.dl.append(sum(tf.values()))
            for t in tf:
                self.df[t] += 1
        self.N = len(chunks)
        self.avgdl = (sum(self.dl) / self.N) if self.N else 0.0

    def search(self, query: str, top_k: int = 6) -> List[Hit]:
        if not self.N:
            return []
        q = set(tokenize(query))
        if not q:
            return []
        scores = [0.0] * self.N
        for term in q:
            df = self.df.get(term, 0)
            if not df:
                continue
            idf = math.log(1 + (self.N - df + 0.5) / (df + 0.5))
            for i, tfc in enumerate(self.tf):
                f = tfc.get(term, 0)
                if not f:
                    continue
                denom = f + self.k1 * (1 - self.b + self.b * self.dl[i] / (self.avgdl or 1))
                scores[i] += idf * (f * (self.k1 + 1)) / denom
        order = sorted(range(self.N), key=lambda i: scores[i], reverse=True)
        hits = []
        for i in order[:top_k]:
            if scores[i] <= 0:
                break
            c = self.chunks[i]
            hits.append(Hit(c.doc_id, c.chunk_id, round(scores[i], 4),
                            c.start_line, c.end_line, c.heading, c.text))
        return hits

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({
            "k1": self.k1, "b": self.b, "N": self.N, "avgdl": self.avgdl,
            "df": dict(self.df), "chunks": [asdict(c) for c in self.chunks],
        }), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> "BM25":
        d = json.loads(path.read_text(encoding="utf-8"))
        m = cls(d["k1"], d["b"])
        m.chunks = [Chunk(**c) for c in d["chunks"]]
        m.df = Counter(d["df"]); m.N = d["N"]; m.avgdl = d["avgdl"]
        m.tf = [Counter(c.tokens) for c in m.chunks]
        m.dl = [sum(t.values()) for t in m.tf]
        return m


# --- The model ----------------------------------------------------------------
class WhatisModel:
    CHUNK_MAX = 1400
    # a sentence must share at least this fraction of the query's content terms
    # to be eligible for the composed answer.
    MIN_OVERLAP = 0.34

    def __init__(self, kb_root: str | Path, index_path: str | Path | None = None):
        self.kb = Path(kb_root)
        self.index_path = Path(index_path) if index_path else (self.kb / ".whatis_model_index.json")
        self.bm25 = BM25()
        self._ready = False

    # --- index ---------------------------------------------------------------
    def _files(self) -> List[Path]:
        return sorted(p for p in self.kb.rglob("*.md") if ".whatis_model_index" not in p.name)

    @staticmethod
    def _paragraphs(text: str):
        lines = text.splitlines()
        buf, start, heading, out = [], 0, "", []

        def flush(end):
            if buf:
                block = "\n".join(buf).strip()
                if block:
                    out.append((start + 1, end, heading, block))

        for i, line in enumerate(lines):
            h = re.match(r"^\s{0,3}(#{1,6})\s+(.*)", line)
            if h:
                flush(i); buf = []; start = i; heading = h.group(2).strip(); continue
            if not line.strip():
                flush(i); buf = []; start = i + 1; continue
            if not buf:
                start = i
            buf.append(line)
        flush(len(lines))
        return out

    def _split_long(self, text: str) -> List[str]:
        if len(text) <= self.CHUNK_MAX:
            return [text]
        parts = re.split(r"(?<=[.!?])\s+|\n(?=\S)", text)
        pieces, buf = [], ""
        for part in parts:
            if len(buf) + len(part) + 1 > self.CHUNK_MAX and buf:
                pieces.append(buf.strip()); buf = part
            else:
                buf = (buf + " " + part).strip()
        if buf.strip():
            pieces.append(buf.strip())
        return pieces or [text]

    def build_index(self) -> int:
        chunks: List[Chunk] = []
        for p in self._files():
            rel = str(p.relative_to(self.kb))
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue
            for s, e, heading, block in self._paragraphs(text):
                off = s
                for piece in self._split_long(block):
                    n = max(1, piece.count("\n") + 1)
                    chunks.append(Chunk(rel, f"{rel}#{off}", off, min(e, off + n - 1),
                                        heading, piece, tokenize(piece)))
                    off += n
        self.bm25.build(chunks)
        self.bm25.save(self.index_path)
        self._ready = True
        return len(chunks)

    def _ensure(self):
        if not self._ready:
            if self.index_path.exists():
                try:
                    self.bm25 = BM25.load(self.index_path); self._ready = True; return
                except Exception:
                    pass
            self.build_index()

    # --- query ---------------------------------------------------------------
    def search(self, query: str, top_k: int = 6) -> List[Hit]:
        self._ensure()
        return self.bm25.search(query, top_k)

    def _sentences(self, text: str) -> List[str]:
        return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n(?=\S)", text) if s.strip()]

    def ask(self, query: str, top_k: int = 6) -> Dict:
        self._ensure()
        hits = self.search(query, top_k)
        if not hits:
            return {"answer": "No matching knowledge in the WhatisThis knowledge base.",
                    "citations": [], "confidence": 0.0, "sources": []}
        qterms = content_terms(query)
        # rank sentences: overlap with query, boosted by the chunk's BM25 rank
        ranked: List[Tuple[float, str, Hit]] = []
        for rank, h in enumerate(hits):
            boost = 1.0 / (1.0 + rank * 0.35)
            for sent in self._sentences(h.text):
                terms = content_terms(sent)
                if not terms:
                    continue
                overlap = len(qterms & terms) / (len(qterms) or 1)
                if overlap < self.MIN_OVERLAP:
                    continue
                score = overlap * boost
                ranked.append((score, sent, h))
        ranked.sort(key=lambda x: x[0], reverse=True)
        picked, seen = [], set()
        for score, sent, h in ranked:
            key = sent.lower()[:90]
            if key in seen:
                continue
            seen.add(key)
            picked.append((sent, h))
            if len(picked) >= 3:
                break
        if not picked:
            # fall back to the head of the single best chunk
            best = hits[0]
            head = " ".join(self._sentences(best.text)[:2])
            picked = [(head or best.text[:300], best)]
        answer = " ".join(s for s, _ in picked)
        # unique citations, in hit order
        cites, seen_doc = [], set()
        for h in hits:
            if h.chunk_id in seen_doc:
                continue
            seen_doc.add(h.chunk_id)
            cites.append({"doc": h.doc_id, "lines": f"{h.start_line}-{h.end_line}",
                          "heading": h.heading, "score": h.score})
        conf = min(1.0, (hits[0].score / 18.0) * (0.6 + 0.4 * len(picked) / 3))
        return {"answer": answer, "citations": cites,
                "confidence": round(conf, 3), "sources": [h.chunk_id for h in hits[:3]]}

    def context(self, query: str, top_k: int = 5) -> str:
        """Grounding block for an LLM generator: top passages with citations."""
        self._ensure()
        hits = self.search(query, top_k)
        blocks = []
        for h in hits:
            blocks.append(f"[{h.doc_id}:{h.start_line}-{h.end_line} | {h.heading}]\n{h.text.strip()}")
        return "\n\n---\n\n".join(blocks)


# --- CLI + server -------------------------------------------------------------
def main(argv: List[str]) -> int:
    kb = os.environ.get("WHATISTHIS_KB", r"C:\Users\User\whatisthis-knowledge")
    ap = argparse.ArgumentParser(prog="whatis_model")
    ap.add_argument("cmd", choices=["index", "ask", "query", "serve"])
    ap.add_argument("text", nargs="*")
    ap.add_argument("--kb", default=kb)
    ap.add_argument("--port", type=int, default=8090)
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args(argv[1:])
    m = WhatisModel(a.kb)
    q = " ".join(a.text)

    if a.cmd == "index":
        print(json.dumps({"indexed_chunks": m.build_index(), "kb": a.kb}))
        return 0
    if a.cmd == "query":
        for h in m.search(q, 6):
            print(f"[{h.score}] {h.doc_id}:{h.start_line}-{h.end_line}  {h.heading}")
        return 0
    if a.cmd == "ask":
        print(json.dumps(m.ask(q), ensure_ascii=False, indent=2))
        return 0
    if a.cmd == "serve":
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from urllib.parse import urlparse, parse_qs
        model = m
        model._ensure()

        class H(BaseHTTPRequestHandler):
            def _send(self, code, obj):
                body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

            def do_GET(self):
                u = urlparse(self.path)
                if u.path == "/health":
                    return self._send(200, {"status": "ok", "model": "whatisthis-kb",
                                            "chunks": model.bm25.N})
                return self._send(404, {"error": "not found"})

            def do_POST(self):
                u = urlparse(self.path)
                n = int(self.headers.get("Content-Length", 0))
                raw = self.rfile.read(n) if n else b"{}"
                try:
                    data = json.loads(raw or b"{}")
                except Exception:
                    return self._send(400, {"error": "bad json"})
                q = data.get("q") or data.get("query") or ""
                if u.path == "/ask":
                    return self._send(200, model.ask(q))
                if u.path == "/context":
                    return self._send(200, {"context": model.context(q)})
                if u.path == "/search":
                    return self._send(200, {"hits": [asdict(h) for h in model.search(q, 6)]})
                return self._send(404, {"error": "not found"})

        srv = ThreadingHTTPServer((a.host, a.port), H)
        print(json.dumps({"serving": f"http://{a.host}:{a.port}", "kb": a.kb,
                          "chunks": model.bm25.N}))
        sys.stdout.flush()
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
