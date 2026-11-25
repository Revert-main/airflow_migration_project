"""WhatisThis formula engine: tokenize, parse, evaluate. No eval, no exec.

The calculator in the web UI sends text typed by a human straight to this
module, so it is written as a compiler, not as a wrapper around Python:
a lexer produces tokens, a precedence parser builds an AST, and an evaluator
walks that AST knowing only the names it was handed. There is no path from a
formula string to ``import``, ``open`` or an attribute lookup -- an unknown
name is an error, not a foothold.

Grammar, lowest precedence first (Excel ordering, so a spreadsheet habit
transfers):

    or        OR
    and       AND
    not       NOT                      (unary)
    compare   = <> != < <= > >=        (no chaining: a < b < c is refused)
    concat    &
    add       + -
    mul       * / %
    shift     << >>
    unary     + -
    pow       ^                        (right associative)
    primary   number, text, cell, range, name, call, list, (expr)

Two conventions worth stating because both are commonly assumed:
  * ``^`` is power, not xor: 2^3^2 is 512. Xor is ``BITXOR``.
  * ``%`` is modulo: 7 % 3 is 1. Percent is ``PERCENT`` or ``/ 100``.
  * ``-2^2`` is -4: power binds tighter than unary minus.

Strings are Excel-style: single or double quoted, with a doubled quote for a
literal quote (``'it''s'``). There are no backslash escapes to get wrong.

Dates are timezone aware in the zone the caller names (default: the host).
Arithmetic follows Excel too, so ``A1 + 7`` is seven days later and
``A2 - A1`` is a number of days, which is what makes the date functions
composable rather than special cases.
"""

from __future__ import annotations

import datetime as dt
import math
import random
import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
from zoneinfo import ZoneInfo

__all__ = [
    "FormulaError", "Result", "evaluate", "evaluate_many", "function_catalog",
    "resolve_timezone", "DEFAULT_TZ",
]

DEFAULT_TZ = "local"

MAX_FORMULA_LEN = 20000
MAX_TOKENS = 4000
MAX_DEPTH = 64
MAX_RANGE_CELLS = 20000


# --------------------------------------------------------------------------
# errors and results
# --------------------------------------------------------------------------

class FormulaError(Exception):
    """A formula the engine refuses. Carries the offset so the UI can point
    at the character that broke it."""

    def __init__(self, message: str, position: Optional[int] = None):
        super().__init__(message)
        self.message = message
        self.position = position

    def __str__(self) -> str:
        text = self.message
        if self.position is not None:
            text += " (at character %d)" % self.position
        return text


@dataclass
class Result:
    """One evaluated formula, shaped for JSON."""

    ok: bool
    result: Any = None
    type: str = "error"
    display: str = ""
    error: Optional[str] = None
    position: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        out = {"ok": self.ok, "result": self.result, "type": self.type,
               "display": self.display}
        if self.error is not None:
            out["error"] = self.error
        if self.position is not None:
            out["position"] = self.position
        return out


# --------------------------------------------------------------------------
# lexer
# --------------------------------------------------------------------------

_NUM_RE = re.compile(
    r"0[xX][0-9a-fA-F]+|0[oO][0-7]+|0[bB][01]+"
    r"|(?:[0-9]+\.[0-9]*|\.[0-9]+|[0-9]+)(?:[eE][+-]?[0-9]+)?"
)
_ID_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_CELL_RE = re.compile(r"[A-Za-z]{1,3}[1-9][0-9]{0,4}")

_TWO_CHAR = ("<<", ">>", "<=", ">=", "<>", "!=")
_ONE_CHAR = set("+-*/%^&<>=!,();:[]")

_TOKEN_CAP_MESSAGE = "formula is too long"


class Token:
    __slots__ = ("kind", "value", "pos")

    def __init__(self, kind: str, value: Any, pos: int):
        self.kind = kind
        self.value = value
        self.pos = pos

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return "Token(%s,%r,%d)" % (self.kind, self.value, self.pos)


def tokenize(src: str) -> List[Token]:
    if len(src) > MAX_FORMULA_LEN:
        raise FormulaError(_TOKEN_CAP_MESSAGE, 0)
    tokens: List[Token] = []
    i = 0
    n = len(src)
    while i < n:
        ch = src[i]
        if ch.isspace():
            i += 1
            continue
        if len(tokens) >= MAX_TOKENS:
            raise FormulaError("formula has too many parts", i)

        if ch in "'\"":
            # Excel quoting: the quote character is doubled to be literal,
            # so there are no escape sequences to mis-handle.
            j = i + 1
            buf: List[str] = []
            closed = False
            while j < n:
                c = src[j]
                if c == ch:
                    if j + 1 < n and src[j + 1] == ch:
                        buf.append(ch)
                        j += 2
                        continue
                    closed = True
                    break
                buf.append(c)
                j += 1
            if not closed:
                raise FormulaError("unterminated text", i)
            tokens.append(Token("str", "".join(buf), i))
            i = j + 1
            continue

        m = _NUM_RE.match(src, i)
        if m:
            text = m.group()
            i = m.end()
            try:
                if text[:2].lower() in ("0x", "0o", "0b"):
                    value: Any = int(text, 0)
                elif any(c in text for c in ".eE") and text[:1] not in ("0", "."):
                    value = float(text)
                elif "." in text or "e" in text or "E" in text:
                    value = float(text)
                else:
                    value = int(text)
            except ValueError:
                value = float(text)
            tokens.append(Token("num", value, m.start()))
            continue

        m = _ID_RE.match(src, i)
        if m:
            text = m.group()
            if text.startswith("_"):
                raise FormulaError(
                    "names may not start with an underscore", m.start())
            tokens.append(Token("id", text, m.start()))
            i = m.end()
            continue

        two = src[i:i + 2]
        if two in _TWO_CHAR:
            tokens.append(Token("op", two, i))
            i += 2
            continue
        if ch in _ONE_CHAR:
            tokens.append(Token("op", ch, i))
            i += 1
            continue
        raise FormulaError("unexpected character %r" % ch, i)

    tokens.append(Token("eof", None, n))
    if len(tokens) > MAX_TOKENS:
        raise FormulaError("formula has too many parts", n)
    return tokens


# --------------------------------------------------------------------------
# AST
# --------------------------------------------------------------------------

class Node:
    __slots__ = ("op", "args", "pos")

    def __init__(self, op: str, args: Sequence[Any], pos: int):
        self.op = op
        self.args = list(args)
        self.pos = pos

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return "Node(%s,%r)" % (self.op, self.args)


_COMPARE_OPS = ("=", "<>", "!=", "<", "<=", ">", ">=")
_WORD_OPS = {"AND": "and", "OR": "or", "NOT": "not"}


class Parser:
    def __init__(self, tokens: List[Token]):
        self.tokens = tokens
        self.i = 0
        self.depth = 0

    # -- helpers ---------------------------------------------------------
    def peek(self, offset: int = 0) -> Token:
        idx = self.i + offset
        if idx >= len(self.tokens):
            idx = len(self.tokens) - 1
        return self.tokens[idx]

    def next(self) -> Token:
        tok = self.peek()
        if tok.kind != "eof":
            self.i += 1
        return tok

    def at_op(self, *values: str) -> bool:
        tok = self.peek()
        return tok.kind == "op" and tok.value in values

    def eat_op(self, *values: str) -> bool:
        if self.at_op(*values):
            self.next()
            return True
        return False

    def expect_op(self, value: str) -> None:
        tok = self.peek()
        if not (tok.kind == "op" and tok.value == value):
            raise FormulaError("expected %r" % value, tok.pos)
        self.next()

    def at_word_op(self, *words: str) -> bool:
        """`A AND B` is an operator; `AND(A, B)` is a function. Only a bare
        word followed by something other than an open paren counts."""
        tok = self.peek()
        if tok.kind != "id" or tok.value.upper() not in words:
            return False
        nxt = self.peek(1)
        if nxt.kind == "op" and nxt.value == "(":
            return False
        return True

    def enter(self) -> None:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise FormulaError("formula is nested too deeply", self.peek().pos)

    def leave(self) -> None:
        self.depth -= 1

    # -- levels ----------------------------------------------------------
    def parse(self) -> Node:
        node = self.parse_or()
        tok = self.peek()
        if tok.kind != "eof":
            raise FormulaError("unexpected %r" % (tok.value,), tok.pos)
        return node

    def parse_or(self) -> Node:
        self.enter()
        node = self.parse_and()
        while self.at_word_op("OR"):
            pos = self.next().pos
            node = Node("or", [node, self.parse_and()], pos)
        self.leave()
        return node

    def parse_and(self) -> Node:
        node = self.parse_not()
        while self.at_word_op("AND"):
            pos = self.next().pos
            node = Node("and", [node, self.parse_not()], pos)
        return node

    def parse_not(self) -> Node:
        if self.at_word_op("NOT"):
            pos = self.next().pos
            return Node("not", [self.parse_not()], pos)
        return self.parse_compare()

    def parse_compare(self) -> Node:
        node = self.parse_concat()
        tok = self.peek()
        if tok.kind == "op" and tok.value in _COMPARE_OPS:
            pos = tok.pos
            self.next()
            right = self.parse_concat()
            after = self.peek()
            if after.kind == "op" and after.value in _COMPARE_OPS:
                raise FormulaError(
                    "cannot chain comparisons; write A < B AND B < C",
                    after.pos)
            return Node("cmp", [tok.value, node, right], pos)
        return node

    def parse_concat(self) -> Node:
        node = self.parse_add()
        while self.at_op("&"):
            pos = self.next().pos
            node = Node("concat", [node, self.parse_add()], pos)
        return node

    def parse_add(self) -> Node:
        node = self.parse_mul()
        while self.at_op("+", "-"):
            tok = self.next()
            node = Node("bin", [tok.value, node, self.parse_mul()], tok.pos)
        return node

    def parse_mul(self) -> Node:
        node = self.parse_shift()
        while self.at_op("*", "/", "%"):
            tok = self.next()
            node = Node("bin", [tok.value, node, self.parse_shift()], tok.pos)
        return node

    def parse_shift(self) -> Node:
        node = self.parse_unary()
        while self.at_op("<<", ">>"):
            tok = self.next()
            node = Node("bin", [tok.value, node, self.parse_unary()], tok.pos)
        return node

    def parse_unary(self) -> Node:
        tok = self.peek()
        if tok.kind == "op" and tok.value in ("+", "-"):
            self.next()
            return Node("un", [tok.value, self.parse_unary()], tok.pos)
        return self.parse_pow()

    def parse_pow(self) -> Node:
        node = self.parse_primary()
        if self.at_op("^"):
            pos = self.next().pos
            # The right operand is unary so 2^-2 works; the left is not, so
            # -2^2 reads as -(2^2).
            node = Node("pow", [node, self.parse_unary()], pos)
        return node

    # -- primary ---------------------------------------------------------
    def parse_primary(self) -> Node:
        tok = self.next()
        if tok.kind == "num":
            return Node("num", [tok.value], tok.pos)
        if tok.kind == "str":
            return Node("str", [tok.value], tok.pos)

        if tok.kind == "op" and tok.value == "(":
            node = self.parse_or()
            self.expect_op(")")
            return node

        if tok.kind == "op" and tok.value == "[":
            items = []
            if not self.at_op("]"):
                items.append(self.parse_or())
                while self.eat_op(","):
                    items.append(self.parse_or())
            self.expect_op("]")
            return Node("list", items, tok.pos)

        if tok.kind != "id":
            raise FormulaError(
                "expected a value, name or function", tok.pos)

        name = tok.value
        upper = name.upper()

        if upper in ("TRUE", "FALSE") and not self.at_op("("):
            return Node("bool", [upper == "TRUE"], tok.pos)

        if self.at_op("("):
            self.next()
            args: List[Node] = []
            if not self.at_op(")"):
                args.append(self.parse_or())
                while self.eat_op(","):
                    args.append(self.parse_or())
            self.expect_op(")")
            return Node("call", [upper, args], tok.pos)

        # A cell or a range: A1, or A1:B4.
        if _CELL_RE.fullmatch(name):
            if self.at_op(":"):
                colon = self.next()
                rhs = self.next()
                if rhs.kind != "id" or not _CELL_RE.fullmatch(rhs.value):
                    raise FormulaError(
                        "expected a cell after ':'", rhs.pos)
                return Node("range", [name.upper(), rhs.value.upper()],
                            colon.pos)
            return Node("cell", [name.upper()], tok.pos)

        return Node("name", [name], tok.pos)


# --------------------------------------------------------------------------
# context
# --------------------------------------------------------------------------

class Context:
    def __init__(self, cells: Optional[Dict[str, Any]] = None,
                 variables: Optional[Dict[str, Any]] = None,
                 tz: Optional[str] = None,
                 now: Optional[dt.datetime] = None):
        clean: Dict[str, Any] = {}
        for key, value in (cells or {}).items():
            text = str(key).strip().upper()
            if not _CELL_RE.fullmatch(text):
                raise FormulaError(
                    "%r is not a cell reference like A1" % str(key))
            clean[text] = value
        self.cells = clean
        self.variables = {str(k): v for k, v in (variables or {}).items()}
        self.tz_key = tz or DEFAULT_TZ
        self.tz = resolve_timezone(self.tz_key)
        if now is None:
            self.now = dt.datetime.now(self.tz)
        else:
            self.now = _to_zone(now, self.tz)


def resolve_timezone(name: Optional[str]) -> ZoneInfo:
    """`local`, an IANA name (Asia/Bangkok) or a fixed offset (+07:00)."""
    if not name or str(name).lower() in ("local", "host", "system"):
        return _local_zone()
    text = str(name).strip()
    if text.upper() in ("UTC", "GMT", "Z", "ZULU"):
        return dt.timezone.utc
    if text[0] in "+-" or text.upper().startswith("UTC+") \
            or text.upper().startswith("UTC-"):
        sign = 1
        body = text.upper().replace("UTC", "")
        if body.startswith("-"):
            sign = -1
            body = body[1:]
        elif body.startswith("+"):
            body = body[1:]
        if ":" in body:
            hours, _, minutes = body.partition(":")
            secs = int(minutes) * 60
        else:
            hours = body
            secs = 0
        if not hours.isdigit() and hours != "":
            raise FormulaError("%r is not a timezone" % str(name))
        offset = sign * (int(hours or 0) * 3600 + secs)
        return dt.timezone(dt.timedelta(seconds=offset))
    try:
        return ZoneInfo(text)
    except Exception as exc:                      # noqa: BLE001
        raise FormulaError("%r is not a timezone" % str(name)) from exc


def _local_zone() -> dt.timezone:
    try:
        # 3.11+; Windows resolves the host zone through the registry.
        local = dt.datetime.now().astimezone().tzinfo
        if local is not None:
            return local  # type: ignore[return-value]
    except Exception:                             # noqa: BLE001
        pass
    return dt.timezone.utc


def _to_zone(value: Any, tz: dt.tzinfo) -> dt.datetime:
    if isinstance(value, dt.datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=tz)
        return value.astimezone(tz)
    if isinstance(value, dt.date):
        return dt.datetime(value.year, value.month, value.day, tzinfo=tz)
    raise FormulaError("expected a date, got %s" % _kind_of(value))


# --------------------------------------------------------------------------
# coercion helpers
# --------------------------------------------------------------------------

_EXCEL_EPOCH = dt.datetime(1899, 12, 30)
_DATE_FORMATS = (
    "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M",
    "%Y-%m-%d", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d %H:%M", "%Y/%m/%d",
    "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y",
    "%d-%m-%Y %H:%M:%S", "%d-%m-%Y",
)


def _kind_of(value: Any) -> str:
    if value is None:
        return "blank"
    if isinstance(value, bool):
        return "logical"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "text"
    if isinstance(value, dt.datetime):
        return "datetime"
    if isinstance(value, dt.date):
        return "date"
    if isinstance(value, (list, tuple)):
        return "list"
    return type(value).__name__


def as_number(value: Any) -> Any:
    if value is None:
        return 0
    if isinstance(value, bool):
        return 1 if value else 0
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        text = value.strip()
        if text == "":
            return 0
        try:
            return int(text)
        except ValueError:
            pass
        try:
            return float(text)
        except ValueError:
            raise FormulaError("%r is not a number" % value)
    if isinstance(value, dt.datetime):
        return to_serial(value, dt.timezone.utc)
    if isinstance(value, dt.date):
        return to_serial(dt.datetime(value.year, value.month, value.day),
                         dt.timezone.utc)
    raise FormulaError("cannot read %s as a number" % _kind_of(value))


def as_int(value: Any) -> int:
    number = as_number(value)
    if isinstance(number, float):
        if not math.isfinite(number):
            raise FormulaError("value is not a finite integer")
        if abs(number - round(number)) > 1e-9:
            raise FormulaError("%s is not a whole number" % _fmt(number))
        return int(round(number))
    return int(number)


def as_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, str):
        return value
    if isinstance(value, float):
        return _fmt(value)
    if isinstance(value, int):
        return str(value)
    if isinstance(value, (dt.datetime, dt.date)):
        return _display(value)
    if isinstance(value, list):
        return ", ".join(_display(v) for v in value)
    return str(value)


def as_bool(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        upper = value.strip().upper()
        if upper in ("TRUE", "YES", "ON"):
            return True
        if upper in ("FALSE", "NO", "OFF", ""):
            return False
        raise FormulaError("%r is not TRUE or FALSE" % value)
    raise FormulaError("%s cannot be read as TRUE or FALSE" % _kind_of(value))


def parse_date_text(text: str) -> dt.datetime:
    body = text.strip()
    if body == "":
        raise FormulaError("empty date text")
    try:
        return dt.datetime.fromisoformat(body.replace("Z", "+00:00"))
    except ValueError:
        pass
    for fmt in _DATE_FORMATS:
        try:
            return dt.datetime.strptime(body, fmt)
        except ValueError:
            continue
    raise FormulaError("%r is not a date" % text)


def as_date(value: Any, ctx: Context) -> dt.datetime:
    if isinstance(value, dt.datetime):
        # An aware datetime keeps its own zone. Pulling it back to ctx.tz
        # here would silently undo an explicit TZ(): DATESTR(TZ(d, 'Asia/
        # Bangkok')) would print the UTC time it started with. Only values
        # that carry no zone -- naive datetimes, dates, text and serials --
        # are given the context zone, which is where they are supposed to be.
        if value.tzinfo is None:
            return value.replace(tzinfo=ctx.tz)
        return value
    if isinstance(value, dt.date):
        return dt.datetime(value.year, value.month, value.day, tzinfo=ctx.tz)
    if isinstance(value, str):
        return _to_zone(parse_date_text(value), ctx.tz)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return from_serial(float(value), ctx.tz)
    raise FormulaError("%s is not a date" % _kind_of(value))


def to_serial(value: dt.datetime, tz: dt.tzinfo) -> float:
    naive = value.astimezone(tz).replace(tzinfo=None) \
        if value.tzinfo else value
    delta = naive - _EXCEL_EPOCH
    return (delta.days
            + delta.seconds / 86400.0
            + delta.microseconds / 86400000000.0)


def from_serial(value: float, tz: dt.tzinfo) -> dt.datetime:
    whole = math.floor(value)
    frac = value - whole
    base = _EXCEL_EPOCH + dt.timedelta(days=whole)
    micro = int(round(frac * 86400 * 1_000_000))
    if micro:
        base = base + dt.timedelta(microseconds=micro)
    return base.replace(tzinfo=tz)


def _fmt(number: float) -> str:
    """Kill float noise without hiding real digits: 0.1 + 0.2 prints 0.3."""
    if not math.isfinite(number):
        return str(number)
    if float(number).is_integer() and abs(number) < 1e15:
        return str(int(number))
    text = repr(float(number))
    if abs(number) >= 1e15 or (abs(number) < 1e-6 and number != 0):
        text = "%.12g" % number
    else:
        text = "%.10f" % number
        text = text.rstrip("0").rstrip(".")
        if text in ("", "-"):
            text = "0"
    return text


def _display(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, dt.datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, dt.date):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)):
        return _fmt(value)
    if isinstance(value, list):
        return "[" + ", ".join(_display(v) for v in value) + "]"
    return str(value)


def _jsonable(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        if not math.isfinite(value):
            return str(value)
        return value
    if isinstance(value, (dt.datetime, dt.date)):
        return _display(value)
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    return str(value)


def _flatten(values: Any) -> List[Any]:
    out: List[Any] = []
    stack = [values]
    while stack:
        item = stack.pop(0)
        if isinstance(item, list):
            stack[0:0] = item
        else:
            out.append(item)
    return out


def _numbers(values: Sequence[Any], what: str) -> List[float]:
    out = []
    for item in values:
        if item is None:
            continue
        if isinstance(item, str) and item.strip() == "":
            continue
        if isinstance(item, dt.datetime) or isinstance(item, dt.date):
            raise FormulaError("%s works on numbers, not dates" % what)
        out.append(as_number(item))
    return out


# --------------------------------------------------------------------------
# cells and ranges
# --------------------------------------------------------------------------

def _col_to_num(col: str) -> int:
    value = 0
    for char in col.upper():
        value = value * 26 + (ord(char) - 64)
    return value


def _num_to_col(num: int) -> str:
    out = ""
    while num > 0:
        num, rem = divmod(num - 1, 26)
        out = chr(65 + rem) + out
    return out or "A"


def _split_cell(cell: str) -> Tuple[int, int]:
    match = _CELL_RE.fullmatch(cell)
    if not match:
        raise FormulaError("%r is not a cell reference like A1" % cell)
    letters = ""
    digits = ""
    for char in cell:
        if char.isalpha():
            letters += char
        else:
            digits += char
    return _col_to_num(letters), int(digits)


def expand_range(start: str, end: str) -> List[str]:
    c1, r1 = _split_cell(start)
    c2, r2 = _split_cell(end)
    lo_c, hi_c = min(c1, c2), max(c1, c2)
    lo_r, hi_r = min(r1, r2), max(r1, r2)
    count = (hi_c - lo_c + 1) * (hi_r - lo_r + 1)
    if count > MAX_RANGE_CELLS:
        raise FormulaError(
            "range spans %d cells; the limit is %d" % (count, MAX_RANGE_CELLS))
    out: List[str] = []
    for row in range(lo_r, hi_r + 1):
        for col in range(lo_c, hi_c + 1):
            out.append("%s%d" % (_num_to_col(col), row))
    return out


def read_cell(ctx: Context, cell: str) -> Any:
    return ctx.cells.get(cell)


# --------------------------------------------------------------------------
# function registry
# --------------------------------------------------------------------------

class Fn:
    __slots__ = ("name", "min_args", "max_args", "group", "doc",
                 "impl", "flatten", "lazy")

    def __init__(self, name: str, min_args: int, max_args: Optional[int],
                 group: str, doc: str, impl: Callable[..., Any],
                 flatten: bool, lazy: bool):
        self.name = name
        self.min_args = min_args
        self.max_args = max_args
        self.group = group
        self.doc = doc
        self.impl = impl
        self.flatten = flatten
        self.lazy = lazy

    def arity_error(self, got: int, pos: int) -> FormulaError:
        if self.max_args is None:
            want = "at least %d" % self.min_args
        elif self.min_args == self.max_args:
            want = "%d" % self.min_args
        else:
            want = "%d to %d" % (self.min_args, self.max_args)
        return FormulaError(
            "%s() takes %s arguments, got %d" % (self.name, want, got), pos)


_FUNCTIONS: Dict[str, Fn] = {}


def func(name: str, min_args: int = 0,
         max_args: Optional[int] = None, group: str = "Math",
         doc: str = "", flatten: Optional[bool] = None, lazy: bool = False):
    """Register a function.

    ``flatten`` defaults from the group: aggregates are given every cell a
    range contains, while a text function handed a list should see the list
    rather than its pieces. Anything unusual sets it explicitly.
    """
    def deco(impl: Callable[..., Any]) -> Callable[..., Any]:
        auto = (group == "Aggregate") if flatten is None else flatten
        _FUNCTIONS[name.upper()] = Fn(
            name.upper(), min_args, max_args, group, doc, impl,
            auto, lazy)
        return impl
    return deco


# --------------------------------------------------------------------------
# evaluation
# --------------------------------------------------------------------------

def _eval(node: Node, ctx: Context) -> Any:
    op = node.op
    args = node.args

    if op == "num":
        return args[0]
    if op == "str":
        return args[0]
    if op == "bool":
        return args[0]
    if op == "cell":
        return read_cell(ctx, args[0])
    if op == "range":
        return [read_cell(ctx, c) for c in expand_range(args[0], args[1])]
    if op == "list":
        return [_eval(a, ctx) for a in args]

    if op == "name":
        name = args[0]
        if name in ctx.variables:
            return ctx.variables[name]
        upper = name.upper()
        if upper in ctx.variables:
            return ctx.variables[upper]
        # Not a variable: refuse rather than guess. A bare word that is not a
        # cell reference is almost always a typo, and returning blank would
        # hide it.
        raise FormulaError(
            "unknown name %r (use cells like A1, or define it in vars)"
            % name, node.pos)

    if op == "un":
        value = _unary(args[0], _eval(args[1], ctx), ctx)
        return value

    if op == "pow":
        base = as_number(_eval(args[0], ctx))
        exponent = as_number(_eval(args[1], ctx))
        try:
            result = float(base) ** float(exponent)
        except (OverflowError, ZeroDivisionError) as exc:
            raise FormulaError(str(exc), node.pos) from exc
        if isinstance(base, int) and isinstance(exponent, int) \
                and exponent >= 0 and abs(result) < 1e15:
            return int(round(result))
        return result

    if op == "bin":
        return _binary(args[0], _eval(args[1], ctx), _eval(args[2], ctx),
                       ctx, node.pos)

    if op == "concat":
        left = _eval(args[0], ctx)
        right = _eval(args[1], ctx)
        if isinstance(left, list) or isinstance(right, list):
            raise FormulaError(
                "cannot join a range with &; use CONCAT or JOIN", node.pos)
        return as_text(left) + as_text(right)

    if op == "cmp":
        return _compare(args[0], _eval(args[1], ctx), _eval(args[2], ctx),
                        node.pos)

    if op == "and":
        left = as_bool(_eval(args[0], ctx))
        if not left:
            return False
        return as_bool(_eval(args[1], ctx))

    if op == "or":
        left = as_bool(_eval(args[0], ctx))
        if left:
            return True
        return as_bool(_eval(args[1], ctx))

    if op == "not":
        return not as_bool(_eval(args[0], ctx))

    if op == "call":
        name, arg_nodes = args
        fn = _FUNCTIONS.get(name.upper())
        if fn is None:
            near = _suggest(name)
            hint = " (did you mean %s?)" % near if near else ""
            raise FormulaError("unknown function %r%s" % (name, hint),
                               node.pos)
        if len(arg_nodes) < fn.min_args or (fn.max_args is not None
                                            and len(arg_nodes) > fn.max_args):
            raise fn.arity_error(len(arg_nodes), node.pos)
        if fn.lazy:
            values = [(lambda n=n: _eval(n, ctx)) for n in arg_nodes]
        else:
            values = [_eval(n, ctx) for n in arg_nodes]
            if fn.flatten:
                # _flatten expands both nested lists and a lone range, so
                # SUM(A1:A5) receives the five cells rather than one list.
                # It is deliberately not applied to lazy functions, whose
                # arguments have not been evaluated yet.
                values = _flatten(values)
        try:
            return fn.impl(values, ctx)
        except FormulaError as exc:
            if exc.position is None:
                exc.position = node.pos
            raise
        except ZeroDivisionError as exc:
            raise FormulaError("division by zero", node.pos) from exc
        except (ValueError, TypeError, OverflowError) as exc:
            raise FormulaError("%s: %s" % (name, exc), node.pos) from exc

    raise FormulaError("cannot evaluate %r" % op, node.pos)


def _suggest(name: str) -> Optional[str]:
    upper = name.upper()
    best = None
    best_score = 0
    for candidate in _FUNCTIONS:
        score = _similarity(upper, candidate)
        if score > best_score:
            best, best_score = candidate, score
    if best and best_score >= 0.6:
        return best
    return None


def _similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    shared = len(set(a) & set(b))
    return shared / float(max(len(a), len(b)))


def _unary(sign: str, value: Any, ctx: Context) -> Any:
    if sign == "+":
        if isinstance(value, dt.datetime) or isinstance(value, dt.date):
            return value
        return as_number(value)
    # Unary minus on a date is meaningless, and silently returning a serial
    # would be worse than saying so.
    if isinstance(value, dt.datetime) or isinstance(value, dt.date):
        raise FormulaError("cannot negate a date")
    number = as_number(value)
    if isinstance(number, int):
        return -number
    return -number


def _date_plus_days(value: Any, days: float) -> Any:
    if isinstance(value, dt.datetime):
        return value + dt.timedelta(days=float(days))
    if isinstance(value, dt.date):
        base = dt.datetime(value.year, value.month, value.day)
        return (base + dt.timedelta(days=float(days))).date()
    return None


def _binary(op: str, left: Any, right: Any, ctx: Context, pos: int) -> Any:
    left_date = isinstance(left, (dt.datetime, dt.date))
    right_date = isinstance(right, (dt.datetime, dt.date))

    if op == "+" or op == "-":
        if left_date and right_date and op == "-":
            a = _to_zone(left, ctx.tz)
            b = _to_zone(right, ctx.tz)
            delta = a - b
            return (delta.days + delta.seconds / 86400.0
                    + delta.microseconds / 86400000000.0)
        if left_date and not right_date:
            moved = _date_plus_days(left, as_number(right) if op == "+"
                                    else -as_number(right))
            if moved is not None:
                return moved
        if right_date and op == "+":
            moved = _date_plus_days(right, as_number(left))
            if moved is not None:
                return moved
        if left_date or right_date:
            raise FormulaError(
                "cannot %s a date by anything but a number of days" % op, pos)

    if left_date or right_date:
        if op == "*":
            raise FormulaError("cannot multiply dates", pos)
        raise FormulaError("cannot %s these values" % op, pos)

    if op in ("+", "-"):
        # Text never silently becomes arithmetic: Excel would coerce "12",
        # which hides a data problem. Blank stays 0 because an empty cell in
        # a sum is genuinely zero.
        a = as_number(left) if left is not None else 0
        b = as_number(right) if right is not None else 0
        result = a + b if op == "+" else a - b
        if isinstance(a, int) and isinstance(b, int):
            return result
        if isinstance(result, float):
            return _tidy(result)
        return result

    if op == "*":
        a = as_number(left) if left is not None else 0
        b = as_number(right) if right is not None else 0
        return _tidy(a * b)
    if op == "/":
        b = as_number(right) if right is not None else 0
        if b == 0:
            raise FormulaError("division by zero", pos)
        return _tidy(as_number(left) / b if left is not None else 0.0)
    if op == "%":
        b = as_number(right) if right is not None else 0
        if b == 0:
            raise FormulaError("division by zero", pos)
        a = as_number(left) if left is not None else 0
        result = math.fmod(float(a), float(b))
        if isinstance(a, int) and isinstance(b, int):
            return int(result)
        return _tidy(result)
    if op in ("<<", ">>"):
        a = as_int(left)
        b = as_int(right)
        if b < 0:
            raise FormulaError("shift count must not be negative", pos)
        if b > 63:
            raise FormulaError("shift count must be 63 or less", pos)
        return (a << b) if op == "<<" else (a >> b)
    raise FormulaError("unknown operator %r" % op, pos)


def _tidy(value: float) -> float:
    if not math.isfinite(value):
        return value
    if abs(value) < 1e-15:
        return 0.0
    # 0.1 + 0.2 is 0.30000000000000004; 12 significant digits removes the
    # artefact while leaving genuine precision alone.
    rounded = float("%.12g" % value)
    return rounded if rounded != 0 else value


def _compare(op: str, left: Any, right: Any, pos: int) -> bool:
    # Comparing nothing to nothing is true, and comparing a blank to 0 is
    # true, because both are how people actually write `IF(A1="")`.
    if left is None and right is None:
        return op in ("=", "==")
    if left is None:
        left = "" if isinstance(right, str) else (0 if isinstance(
            right, (int, float, bool)) else left)
    if right is None:
        right = "" if isinstance(left, str) else (0 if isinstance(
            left, (int, float, bool)) else right)

    both_dates = isinstance(left, (dt.datetime, dt.date)) and \
        isinstance(right, (dt.datetime, dt.date))
    if both_dates:
        left = _to_zone(left, dt.timezone.utc)
        right = _to_zone(right, dt.timezone.utc)
    elif isinstance(left, bool) and isinstance(right, bool):
        left, right = int(left), int(right)
    elif isinstance(left, (int, float)) and isinstance(right, (int, float)):
        pass
    elif isinstance(left, str) and isinstance(right, str):
        pass
    else:
        # A date against a number means the serial, which is what makes
        # `A1 > 45000` a useful filter.
        if isinstance(left, (dt.datetime, dt.date)) and \
                isinstance(right, (int, float)):
            left = to_serial(_to_zone(left, dt.timezone.utc),
                             dt.timezone.utc)
        elif isinstance(right, (dt.datetime, dt.date)) and \
                isinstance(left, (int, float)):
            right = to_serial(_to_zone(right, dt.timezone.utc),
                              dt.timezone.utc)
        elif isinstance(left, str) and isinstance(right, str):
            pass
        else:
            raise FormulaError(
                "cannot compare %s with %s" % (_kind_of(left),
                                               _kind_of(right)), pos)
    if isinstance(left, str) and isinstance(right, str):
        if op == "=":
            return left == right
        if op in ("<>", "!="):
            return left != right
        # Ordering text: use case-folded comparison so "apple" < "Banana"
        # behaves the way a sort does.
        left_cmp: Any = left.casefold()
        right_cmp: Any = right.casefold()
    else:
        left_cmp, right_cmp = left, right
        if op == "=":
            return left_cmp == right_cmp
        if op in ("<>", "!="):
            return left_cmp != right_cmp
    try:
        if op == "<":
            return left_cmp < right_cmp
        if op == "<=":
            return left_cmp <= right_cmp
        if op == ">":
            return left_cmp > right_cmp
        if op == ">=":
            return left_cmp >= right_cmp
    except TypeError as exc:
        raise FormulaError(
            "cannot compare %s with %s" % (_kind_of(left),
                                           _kind_of(right)), pos) from exc
    raise FormulaError("unknown comparison %r" % op, pos)


# --------------------------------------------------------------------------
# math and logic functions
# --------------------------------------------------------------------------

def _round_half_up(value: Any, digits: int = 0) -> Any:
    number = as_number(value)
    quant = Decimal(1).scaleb(-int(digits))
    dec = Decimal(repr(float(number))).quantize(quant, rounding=ROUND_HALF_UP)
    if digits <= 0:
        return int(dec)
    return float(dec)


@func("ABS", 1, 1, "Math", "Absolute value.")
def _f_abs(args, ctx):
    n = as_number(args[0])
    return abs(n)


@func("SIGN", 1, 1, "Math", "Sign: -1, 0 or 1.")
def _f_sign(args, ctx):
    return 0 if (v := as_number(args[0])) == 0 else (1 if v > 0 else -1)


@func("ROUND", 1, 2, "Math", "Round half away from zero. ROUND(2.5) = 3.")
def _f_round(args, ctx):
    return _round_half_up(args[0], as_int(args[1]) if len(args) > 1 else 0)


@func("ROUNDDOWN", 1, 2, "Math", "Round toward zero.")
def _f_rounddown(args, ctx):
    digits = as_int(args[1]) if len(args) > 1 else 0
    n = as_number(args[0]) * (10 ** digits)
    n = math.floor(n) if n >= 0 else math.ceil(n)
    return int(n) if digits <= 0 else n / (10 ** digits)


@func("ROUNDUP", 1, 2, "Math", "Round away from zero.")
def _f_roundup(args, ctx):
    digits = as_int(args[1]) if len(args) > 1 else 0
    n = as_number(args[0]) * (10 ** digits)
    n = math.ceil(n) if n >= 0 else math.floor(n)
    return int(n) if digits <= 0 else n / (10 ** digits)


@func("CEIL", 1, 1, "Math", "Round up to the next whole number.")
def _f_ceil(args, ctx):
    return math.ceil(as_number(args[0]))


@func("FLOOR", 1, 1, "Math", "Round down to the previous whole number.")
def _f_floor(args, ctx):
    return math.floor(as_number(args[0]))


@func("TRUNC", 1, 1, "Math", "Drop the fractional part.")
def _f_trunc(args, ctx):
    return math.trunc(as_number(args[0]))


@func("SQRT", 1, 1, "Math", "Square root. Negative input is an error.")
def _f_sqrt(args, ctx):
    n = as_number(args[0])
    if n < 0:
        raise FormulaError("SQRT of a negative number")
    return math.sqrt(n)


@func("EXP", 1, 1, "Math", "e raised to a power.")
def _f_exp(args, ctx):
    return math.exp(as_number(args[0]))


@func("LN", 1, 1, "Math", "Natural logarithm.")
def _f_ln(args, ctx):
    n = as_number(args[0])
    if n <= 0:
        raise FormulaError("LN needs a positive number")
    return math.log(n)


@func("LOG10", 1, 1, "Math", "Base-10 logarithm.")
def _f_log10(args, ctx):
    n = as_number(args[0])
    if n <= 0:
        raise FormulaError("LOG10 needs a positive number")
    return math.log10(n)


@func("LOG", 1, 2, "Math", "LOG(n) is base 10; LOG(n, base) sets the base.")
def _f_log(args, ctx):
    n = as_number(args[0])
    if n <= 0:
        raise FormulaError("LOG needs a positive number")
    base = as_number(args[1]) if len(args) > 1 else 10.0
    if base <= 0 or base == 1:
        raise FormulaError("LOG base must be positive and not 1")
    return math.log(n, base)


@func("POW", 2, 2, "Math", "POW(base, exponent). Same as base ^ exponent.")
def _f_pow(args, ctx):
    return _tidy(float(as_number(args[0])) ** float(as_number(args[1])))


@func("MOD", 2, 2, "Math", "Remainder, sign follows the divisor (Excel).")
def _f_mod(args, ctx):
    a = as_number(args[0])
    b = as_number(args[1])
    if b == 0:
        raise FormulaError("MOD by zero")
    return a - b * math.floor(a / b)


@func("PERCENT", 1, 1, "Math", "50 becomes 0.5. Divides by 100.")
def _f_percent(args, ctx):
    return _tidy(as_number(args[0]) / 100.0)


@func("PI", 0, 0, "Math", "The constant pi.")
def _f_pi(args, ctx):
    return math.pi


@func("RAND", 0, 0, "Math", "Random 0 to 1.")
def _f_rand(args, ctx):
    return random.random()


@func("RANDBETWEEN", 2, 2, "Math", "Random whole number between two bounds.")
def _f_randbetween(args, ctx):
    low, high = as_int(args[0]), as_int(args[1])
    if low > high:
        raise FormulaError("RANDBETWEEN: low is above high")
    return random.randint(low, high)


@func("FACT", 1, 1, "Math", "Factorial.")
def _f_fact(args, ctx):
    n = as_int(args[0])
    if n < 0:
        raise FormulaError("FACT of a negative number")
    if n > 170:
        raise FormulaError("FACT is too large to represent")
    return math.factorial(n)


@func("GCD", 1, None, "Math", "Greatest common divisor of every argument.")
def _f_gcd(args, ctx):
    nums = [abs(as_int(a)) for a in _flatten(args)]
    if not nums:
        raise FormulaError("GCD needs at least one number")
    out = nums[0]
    for n in nums[1:]:
        out = math.gcd(out, n)
    return out


@func("LCM", 1, None, "Math", "Least common multiple of every argument.")
def _f_lcm(args, ctx):
    nums = [abs(as_int(a)) for a in _flatten(args)]
    if not nums:
        raise FormulaError("LCM needs at least one number")
    out = nums[0]
    for n in nums[1:]:
        out = out * n // math.gcd(out, n) if (out and n) else 0
    return out


# -- trigonometry ---------------------------------------------------------
# Angles are in radians, as in Python's math module; DEG/RAD convert to and
# from degrees for people who think in degrees. Domain errors are explicit so
# the UI shows a sentence instead of a Python traceback.

@func("SIN", 1, 1, "Trigonometry", "Sine of an angle in radians. SIN(PI()/2) = 1.")
def _f_sin(args, ctx):
    return _tidy(math.sin(as_number(args[0])))


@func("COS", 1, 1, "Trigonometry", "Cosine of an angle in radians. COS(0) = 1.")
def _f_cos(args, ctx):
    return _tidy(math.cos(as_number(args[0])))


@func("TAN", 1, 1, "Trigonometry", "Tangent of an angle in radians.")
def _f_tan(args, ctx):
    return _tidy(math.tan(as_number(args[0])))


@func("ASIN", 1, 1, "Trigonometry", "Arc sine in radians. Input must be -1 to 1.")
def _f_asin(args, ctx):
    n = as_number(args[0])
    if n < -1 or n > 1:
        raise FormulaError("ASIN needs a number between -1 and 1")
    return _tidy(math.asin(n))


@func("ACOS", 1, 1, "Trigonometry", "Arc cosine in radians. Input must be -1 to 1.")
def _f_acos(args, ctx):
    n = as_number(args[0])
    if n < -1 or n > 1:
        raise FormulaError("ACOS needs a number between -1 and 1")
    return _tidy(math.acos(n))


@func("ATAN", 1, 1, "Trigonometry", "Arc tangent in radians.")
def _f_atan(args, ctx):
    return _tidy(math.atan(as_number(args[0])))


@func("ATAN2", 2, 2, "Trigonometry", "ATAN2(y, x): angle of point (x, y) in radians.")
def _f_atan2(args, ctx):
    return _tidy(math.atan2(as_number(args[0]), as_number(args[1])))


@func("SINH", 1, 1, "Trigonometry", "Hyperbolic sine.")
def _f_sinh(args, ctx):
    return _tidy(math.sinh(as_number(args[0])))


@func("COSH", 1, 1, "Trigonometry", "Hyperbolic cosine.")
def _f_cosh(args, ctx):
    return _tidy(math.cosh(as_number(args[0])))


@func("TANH", 1, 1, "Trigonometry", "Hyperbolic tangent.")
def _f_tanh(args, ctx):
    return _tidy(math.tanh(as_number(args[0])))


@func("DEG", 1, 1, "Trigonometry", "Radians to degrees. DEG(PI()) = 180.")
def _f_deg(args, ctx):
    return _tidy(math.degrees(as_number(args[0])))


@func("RAD", 1, 1, "Trigonometry", "Degrees to radians. RAD(180) = PI().")
def _f_rad(args, ctx):
    return _tidy(math.radians(as_number(args[0])))


# Spreadsheet spellings for the same two conversions, like AVG -> AVERAGE.
_FUNCTIONS["DEGREES"] = _FUNCTIONS["DEG"]
_FUNCTIONS["RADIANS"] = _FUNCTIONS["RAD"]


# -- aggregates -----------------------------------------------------------

def _all_values(args) -> List[Any]:
    flat = _flatten(args)
    return [v for v in flat if v is not None
            and not (isinstance(v, str) and v.strip() == "")]


@func("SUM", 0, None, "Aggregate", "Adds every number in the arguments.")
def _f_sum(args, ctx):
    total: Any = 0
    for item in _all_values(args):
        if isinstance(item, (list, tuple)):
            continue
        n = as_number(item)
        total = total + n
    return total if isinstance(total, float) else total


@func("PRODUCT", 0, None, "Aggregate", "Multiplies every number.")
def _f_product(args, ctx):
    values = _all_values(args)
    if not values:
        return 0
    total = 1.0
    for item in values:
        total *= float(as_number(item))
    return _tidy(total)


@func("AVERAGE", 1, None, "Aggregate", "Mean of the numbers.")
def _f_average(args, ctx):
    values = _numbers(_all_values(args), "AVERAGE")
    if not values:
        raise FormulaError("AVERAGE has no numbers to average")
    return _tidy(sum(values) / len(values))


_FUNCTIONS["AVG"] = _FUNCTIONS["AVERAGE"]


@func("MEAN", 1, None, "Aggregate", "Alias of AVERAGE.")
def _f_mean(args, ctx):
    return _f_average(args, ctx)


@func("MEDIAN", 1, None, "Aggregate", "Middle value.")
def _f_median(args, ctx):
    values = sorted(_numbers(_all_values(args), "MEDIAN"))
    if not values:
        raise FormulaError("MEDIAN has no numbers")
    mid = len(values) // 2
    if len(values) % 2:
        return values[mid]
    return _tidy((values[mid - 1] + values[mid]) / 2)


@func("COUNT", 0, None, "Aggregate",
      "How many cells hold a number.")
def _f_count(args, ctx):
    return sum(1 for v in _flatten(args)
               if isinstance(v, (int, float)) and not isinstance(v, bool))


@func("COUNTA", 0, None, "Aggregate", "How many cells are not blank.")
def _f_counta(args, ctx):
    return len(_all_values(args))


@func("COUNTBLANK", 1, None, "Aggregate", "How many cells are blank.")
def _f_countblank(args, ctx):
    return sum(1 for v in _flatten(args) if v is None
               or (isinstance(v, str) and v.strip() == ""))


@func("MIN", 0, None, "Aggregate", "Smallest number.")
def _f_min(args, ctx):
    values = _numbers(_all_values(args), "MIN")
    if not values:
        raise FormulaError("MIN has no numbers")
    return values[0] if len(values) == 1 else min(values)


@func("MAX", 0, None, "Aggregate", "Largest number.")
def _f_max(args, ctx):
    values = _numbers(_all_values(args), "MAX")
    if not values:
        raise FormulaError("MAX has no numbers")
    return values[0] if len(values) == 1 else max(values)


@func("STDEV", 1, None, "Aggregate", "Sample standard deviation.")
def _f_stdev(args, ctx):
    values = _numbers(_all_values(args), "STDEV")
    if len(values) < 2:
        raise FormulaError("STDEV needs at least two numbers")
    mean = sum(values) / len(values)
    var = sum((v - mean) ** 2 for v in values) / (len(values) - 1)
    return math.sqrt(var)


@func("VAR", 1, None, "Aggregate", "Sample variance.")
def _f_var(args, ctx):
    values = _numbers(_all_values(args), "VAR")
    if len(values) < 2:
        raise FormulaError("VAR needs at least two numbers")
    mean = sum(values) / len(values)
    return sum((v - mean) ** 2 for v in values) / (len(values) - 1)


# -- text -----------------------------------------------------------------

@func("LEN", 1, 1, "Text", "Number of characters.")
def _f_len(args, ctx):
    return len(as_text(args[0]))


@func("UPPER", 1, 1, "Text", "Upper case.")
def _f_upper(args, ctx):
    return as_text(args[0]).upper()


@func("LOWER", 1, 1, "Text", "Lower case.")
def _f_lower(args, ctx):
    return as_text(args[0]).lower()


@func("TRIM", 1, 1, "Text", "Remove leading and trailing spaces.")
def _f_trim(args, ctx):
    return as_text(args[0]).strip()


@func("PROPER", 1, 1, "Text", "Capitalise each word.")
def _f_proper(args, ctx):
    return " ".join(w.capitalize() for w in as_text(args[0]).split())


@func("LEFT", 1, 2, "Text", "First n characters (default 1).")
def _f_left(args, ctx):
    n = as_int(args[1]) if len(args) > 1 else 1
    return as_text(args[0])[:max(0, n)]


@func("RIGHT", 1, 2, "Text", "Last n characters (default 1).")
def _f_right(args, ctx):
    n = as_int(args[1]) if len(args) > 1 else 1
    text = as_text(args[0])
    return text[len(text) - max(0, n):] if n else ""


@func("MID", 3, 3, "Text", "MID(text, start, length) -- 1-based.")
def _f_mid(args, ctx):
    text = as_text(args[0])
    start = max(0, as_int(args[1]) - 1)
    length = max(0, as_int(args[2]))
    return text[start:start + length]


@func("CONCAT", 0, None, "Text", "Joins values with nothing between.")
def _f_concat(args, ctx):
    return "".join(as_text(v) for v in _all_values(args))


@func("TEXTJOIN", 3, None, "Text",
      "TEXTJOIN(separator, skip_blanks, a, b, ...) joins with a separator.")
def _f_textjoin(args, ctx):
    sep = as_text(args[0])
    skip = as_bool(args[1])
    rest = _flatten(list(args[2:]))
    if skip:
        rest = [v for v in rest if v is not None and as_text(v) != ""]
    return sep.join(as_text(v) for v in rest)


@func("JOIN", 2, None, "Text",
      "JOIN(separator, a, b, ...) joins with a separator.")
def _f_join(args, ctx):
    sep = as_text(args[0])
    return sep.join(as_text(v) for v in _all_values(_flatten(list(args[1:]))))


@func("SPLIT", 2, 2, "Text",
      "SPLIT(text, separator) returns the pieces as a list.")
def _f_split(args, ctx):
    return [part for part in as_text(args[0]).split(as_text(args[1]))]


@func("REPT", 2, 2, "Text", "REPT(text, times) repeats a string.")
def _f_rept(args, ctx):
    times = as_int(args[1])
    if times < 0:
        raise FormulaError("REPT count must not be negative")
    if times * len(as_text(args[0])) > 100000:
        raise FormulaError("REPT result would be too long")
    return as_text(args[0]) * times


@func("REPLACE", 4, 4, "Text",
      "REPLACE(text, start, length, with) -- 1-based.")
def _f_replace(args, ctx):
    text = as_text(args[0])
    start = max(0, as_int(args[1]) - 1)
    length = max(0, as_int(args[2]))
    return text[:start] + as_text(args[3]) + text[start + length:]


@func("SUBSTITUTE", 3, 3, "Text",
      "SUBSTITUTE(text, find, replace) -- every occurrence.")
def _f_substitute(args, ctx):
    return as_text(args[0]).replace(as_text(args[1]), as_text(args[2]))


@func("FIND", 2, 3, "Text",
      "FIND(needle, haystack, [start]) is case-sensitive; 0 when absent.")
def _f_find(args, ctx):
    needle = as_text(args[0])
    hay = as_text(args[1])
    start = (as_int(args[2]) - 1) if len(args) > 2 else 0
    idx = hay.find(needle, max(0, start))
    return 0 if idx < 0 else idx + 1


@func("SEARCH", 2, 3, "Text",
      "Like FIND but case-insensitive; 0 when absent.")
def _f_search(args, ctx):
    needle = as_text(args[0]).casefold()
    hay = as_text(args[1]).casefold()
    start = (as_int(args[2]) - 1) if len(args) > 2 else 0
    idx = hay.find(needle, max(0, start))
    return 0 if idx < 0 else idx + 1


@func("CHAR", 1, 1, "Text", "Character for a code point.")
def _f_char(args, ctx):
    code = as_int(args[0])
    if not 0 <= code <= 0x10FFFF:
        raise FormulaError("code point out of range")
    return chr(code)


@func("CODE", 1, 1, "Text", "Code point of the first character.")
def _f_code(args, ctx):
    text = as_text(args[0])
    if not text:
        raise FormulaError("CODE of an empty string")
    return ord(text[0])


@func("NUMBER", 1, 1, "Text", "Render a number without trailing noise.")
def _f_number(args, ctx):
    return _fmt(as_number(args[0]))


# -- logic ----------------------------------------------------------------

def _f_if(args, ctx, _pos=None):
    """Lazy: only the chosen branch is evaluated, so IF(A1<>0, 100/A1, 0)
    is safe when A1 is blank or zero."""
    condition = as_bool(args[0]())
    if condition:
        return args[1]() if len(args) > 1 else True
    if len(args) > 2:
        return args[2]()
    return False


_FUNCTIONS["IF"] = Fn("IF", 2, 3, "Logic",
                      "IF(condition, then, [otherwise]). Second branch is "
                      "only evaluated when needed.", _f_if, True, True)


def _f_ifs(args, ctx):
    if len(args) % 2:
        raise FormulaError(
            "IFS takes pairs: condition, value, condition, value...")
    for index in range(0, len(args), 2):
        if as_bool(args[index]()):
            return args[index + 1]()
    raise FormulaError("IFS found no TRUE condition")


_FUNCTIONS["IFS"] = Fn("IFS", 2, None, "Logic",
                       "IFS(condition1, value1, condition2, value2, ...).",
                       _f_ifs, True, True)


def _f_iferror(args, ctx):
    try:
        value = args[0]()
    except FormulaError:
        return args[1]()
    if isinstance(value, str) and value.startswith("#"):
        return args[1]()
    return value


_FUNCTIONS["IFERROR"] = Fn("IFERROR", 2, 2, "Logic",
                           "IFERROR(expression, fallback).", _f_iferror,
                           True, True)


_FUNCTIONS["IFNA"] = _FUNCTIONS["IFERROR"]


def _f_and(args, ctx):
    if not args:
        return True
    for item in _flatten([a() for a in args]):
        if item is None:
            continue
        if not as_bool(item):
            return False
    return True


_FUNCTIONS["AND"] = Fn("AND", 0, None, "Logic",
                       "TRUE when every argument is true.", _f_and, True, True)


def _f_or(args, ctx):
    for item in _flatten([a() for a in args]):
        if item is None:
            continue
        if as_bool(item):
            return True
    return False


_FUNCTIONS["OR"] = Fn("OR", 0, None, "Logic",
                      "TRUE when any argument is true.", _f_or, True, True)


def _f_not(args, ctx):
    return not as_bool(args[0])


_FUNCTIONS["NOT"] = Fn("NOT", 1, 1, "Logic", "Inverts TRUE/FALSE.",
                       _f_not, True, False)


def _f_xor(args, ctx):
    flags = [as_bool(v) for v in _flatten(args) if v is not None]
    return sum(1 for f in flags if f) % 2 == 1


_FUNCTIONS["XOR"] = Fn("XOR", 1, None, "Logic",
                       "TRUE when an odd number of arguments is true.",
                       _f_xor, True, False)


@func("TRUE", 0, 0, "Logic", "The value TRUE.")
def _f_true(args, ctx):
    return True


@func("FALSE", 0, 0, "Logic", "The value FALSE.")
def _f_false(args, ctx):
    return False


@func("SWITCH", 2, None, "Logic",
      "SWITCH(value, case1, result1, ..., [default]).")
def _f_switch(args, ctx):
    target = args[0]
    rest = list(args[1:])
    if len(rest) % 2 == 1:
        default = rest.pop()
    else:
        default = None
    index = 0
    while index + 1 < len(rest):
        if _compare("=", target, rest[index], None):
            return rest[index + 1]
        index += 2
    if default is not None:
        return default
    raise FormulaError("SWITCH found no matching case")


@func("ISBLANK", 1, 1, "Logic", "TRUE when the cell is empty.")
def _f_isblank(args, ctx):
    value = args[0]
    return value is None or (isinstance(value, str) and value.strip() == "")


@func("ISNUMBER", 1, 1, "Logic", "TRUE for a number.")
def _f_isnumber(args, ctx):
    return isinstance(args[0], (int, float)) and not isinstance(args[0], bool)


@func("ISTEXT", 1, 1, "Logic", "TRUE for text.")
def _f_istext(args, ctx):
    return isinstance(args[0], str)


@func("ISLOGICAL", 1, 1, "Logic", "TRUE for TRUE or FALSE.")
def _f_islogical(args, ctx):
    return isinstance(args[0], bool)


@func("ISERROR", 1, 1, "Logic",
      "TRUE when the expression raises. Wrap the part that may fail.")
def _f_iserror(args, ctx):
    # Nothing has been evaluated yet for a lazy argument; errors surface in
    # IFERROR instead. This form checks the *value* for an error marker.
    value = args[0]
    return isinstance(value, str) and value.startswith("#")


@func("N", 1, 1, "Logic", "Value as a number; text becomes 0.")
def _f_n(args, ctx):
    value = args[0]
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return value
    if value is None:
        return 0
    if isinstance(value, str):
        try:
            return float(value)
        except ValueError:
            return 0
    return as_number(value)


@func("TYPEOF", 1, 1, "Logic",
      "What kind of value this is: number, text, logical, datetime, blank, "
      "list.")
def _f_typeof(args, ctx):
    return _kind_of(args[0])


def _f_iserror_call(args, ctx):
    try:
        args[0]()
        return False
    except FormulaError:
        return True


_FUNCTIONS["ISERR"] = Fn("ISERR", 1, 1, "Logic",
                         "TRUE when the expression raises. Lazy.",
                         _f_iserror_call, True, True)


# --------------------------------------------------------------------------
# date and time
#
# Everything here works on a timezone-aware datetime in the zone the caller
# named, so NOW() in Bangkok and NOW() in UTC differ on purpose instead of
# by accident. Arithmetic stays Excel's: a date plus a number is that many
# days later, and the difference between two dates is a number of days.
# --------------------------------------------------------------------------

_MONTH_LEN = (31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)

_UNIT_ALIASES = {
    "d": "day", "day": "day", "days": "day",
    "w": "week", "wk": "week", "week": "week", "weeks": "week",
    "mo": "month", "mon": "month", "month": "month", "months": "month",
    "q": "quarter", "quarter": "quarter", "quarters": "quarter",
    "y": "year", "yr": "year", "year": "year", "years": "year",
    "h": "hour", "hr": "hour", "hour": "hour", "hours": "hour",
    "mi": "minute", "min": "minute", "minute": "minute",
    "minutes": "minute",
    "s": "second", "sec": "second", "second": "second",
    "seconds": "second",
    "wd": "workday", "workday": "workday", "workdays": "workday",
}


def _month_len(year: int, month: int) -> int:
    if month == 2:
        leap = (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0)
        return 29 if leap else 28
    return _MONTH_LEN[month - 1]


def _add_months(when: dt.datetime, months: int) -> dt.datetime:
    total = when.year * 12 + (when.month - 1) + months
    year, month = divmod(total, 12)
    month += 1
    # 31 January plus one month is 28/29 February, not an exception.
    day = min(when.day, _month_len(year, month))
    return when.replace(year=year, month=month, day=day)


def _make_date(year: Any, month: Any, day: Any,
               tz: dt.tzinfo) -> dt.datetime:
    y = as_int(year)
    m = as_int(month)
    d = as_int(day)
    y += (m - 1) // 12
    m = (m - 1) % 12 + 1
    # Built from the first of the month plus a day offset so that
    # DATE(2026, 13, 1) rolls into the next year and DATE(y, m, 0) lands on
    # the last day of the previous month, exactly as a spreadsheet does.
    return dt.datetime(y, m, 1, tzinfo=tz) + dt.timedelta(days=d - 1)


def _norm_unit(text: Any) -> str:
    key = as_text(text).strip().lower()
    if key not in _UNIT_ALIASES:
        raise FormulaError(
            "unknown unit %r; try day, week, month, quarter, year, hour, "
            "minute, second or workday" % as_text(text))
    return _UNIT_ALIASES[key]


def _holidays_from(args: Sequence[Any], ctx: Context) -> set:
    out = set()
    for item in _flatten(list(args[2:])):
        if item is None:
            continue
        out.add(as_date(item, ctx).date())
    return out


def _shift_workday(when: dt.datetime, days: int, holidays: set) -> dt.datetime:
    step = 1 if days >= 0 else -1
    remaining = abs(int(days))
    current = when
    guard = 0
    while remaining:
        current = current + dt.timedelta(days=step)
        guard += 1
        if guard > 4000:
            raise FormulaError("WORKDAY ran past 4000 days")
        probe = current.date()
        if probe.weekday() >= 5 or probe in holidays:
            continue
        remaining -= 1
    return current


def _shift(when: dt.datetime, count: int, unit: str,
           holidays: set) -> dt.datetime:
    if unit == "day":
        return when + dt.timedelta(days=count)
    if unit == "week":
        return when + dt.timedelta(days=7 * count)
    if unit == "month":
        return _add_months(when, count)
    if unit == "quarter":
        return _add_months(when, count * 3)
    if unit == "year":
        return _add_months(when, count * 12)
    if unit == "hour":
        return when + dt.timedelta(hours=count)
    if unit == "minute":
        return when + dt.timedelta(minutes=count)
    if unit == "second":
        return when + dt.timedelta(seconds=count)
    if unit == "workday":
        return _shift_workday(when, count, holidays)
    raise FormulaError("unknown unit %r" % unit)


@func("NOW", 0, 0, "Date & time",
      "Current date and time in the active time zone.")
def _f_now(args, ctx):
    return ctx.now


@func("TODAY", 0, 0, "Date & time", "Today at midnight in the active zone.")
def _f_today(args, ctx):
    return ctx.now.replace(hour=0, minute=0, second=0, microsecond=0)


@func("DATE", 3, 3, "Date & time",
      "DATE(year, month, day). Out-of-range month or day rolls over, so "
      "DATE(2026, 13, 1) is 2027-01-01.")
def _f_date(args, ctx):
    return _make_date(args[0], args[1], args[2], ctx.tz)


@func("TIME", 3, 3, "Date & time",
      "TIME(hour, minute, second) returns a fraction of a day; use HMS() to "
      "see it as a clock time.")
def _f_time(args, ctx):
    h, m, s = as_int(args[0]), as_int(args[1]), as_int(args[2])
    if not (0 <= h <= 23 and 0 <= m <= 59 and 0 <= s <= 59):
        raise FormulaError("TIME is out of range")
    return _tidy((h * 3600 + m * 60 + s) / 86400.0)


@func("HMS", 1, 1, "Date & time",
      "Render a day fraction as HH:MM:SS, or the time part of a date.")
def _f_hms(args, ctx):
    value = args[0]
    if isinstance(value, dt.datetime):
        return value.strftime("%H:%M:%S")
    if isinstance(value, dt.date):
        return "00:00:00"
    fraction = float(as_number(value))
    total = int(round(abs(fraction) * 86400))
    sign = "-" if fraction < 0 else ""
    return "%s%02d:%02d:%02d" % (
        sign, total // 3600, (total % 3600) // 60, total % 60)


@func("YEAR", 1, 1, "Date & time", "Four-digit year.")
def _f_year(args, ctx):
    return as_date(args[0], ctx).year


@func("MONTH", 1, 1, "Date & time", "Month, 1 to 12.")
def _f_month(args, ctx):
    return as_date(args[0], ctx).month


@func("DAY", 1, 1, "Date & time", "Day of the month.")
def _f_day(args, ctx):
    return as_date(args[0], ctx).day


@func("HOUR", 1, 1, "Date & time", "Hour, 0 to 23.")
def _f_hour(args, ctx):
    return as_date(args[0], ctx).hour


@func("MINUTE", 1, 1, "Date & time", "Minute, 0 to 59.")
def _f_minute(args, ctx):
    return as_date(args[0], ctx).minute


@func("SECOND", 1, 1, "Date & time", "Second, 0 to 59.")
def _f_second(args, ctx):
    return as_date(args[0], ctx).second


@func("WEEKDAY", 1, 2, "Date & time",
      "WEEKDAY(date, [type]). Type 1: Sun=1..Sat=7 (default), 2: Mon=1..Sun=7, "
      "3: Mon=0..Sun=6.")
def _f_weekday(args, ctx):
    weekday = as_date(args[0], ctx).weekday()
    kind = as_int(args[1]) if len(args) > 1 else 1
    if kind == 1:
        return (weekday + 1) % 7 + 1
    if kind == 2:
        return weekday + 1
    if kind == 3:
        return weekday
    raise FormulaError("WEEKDAY type must be 1, 2 or 3")


@func("WEEKNUM", 1, 2, "Date & time",
      "WEEKNUM(date, [type]). Type 1 counts weeks from Sunday, 2 from Monday. "
      "1 January is always in week 1.")
def _f_weeknum(args, ctx):
    when = as_date(args[0], ctx).date()
    kind = as_int(args[1]) if len(args) > 1 else 1
    if kind not in (1, 2):
        raise FormulaError("WEEKNUM type must be 1 (Sunday) or 2 (Monday)")
    jan1 = dt.datetime(when.year, 1, 1).weekday()
    offset = (jan1 + 1) % 7 if kind == 1 else jan1
    return (when.timetuple().tm_yday - 1 + offset) // 7 + 1


@func("ISOWEEKNUM", 1, 1, "Date & time",
      "ISO-8601 week number, where week 1 holds the first Thursday.")
def _f_isoweeknum(args, ctx):
    return as_date(args[0], ctx).isocalendar()[1]


@func("QUARTER", 1, 1, "Date & time", "Calendar quarter, 1 to 4.")
def _f_quarter(args, ctx):
    return (as_date(args[0], ctx).month - 1) // 3 + 1


@func("DATEADD", 3, 3, "Date & time",
      "DATEADD(date, n, unit) shifts by n units. Units: day, week, month, "
      "quarter, year, hour, minute, second, workday.")
def _f_dateadd(args, ctx):
    when = as_date(args[0], ctx)
    count = as_int(args[1])
    unit = _norm_unit(args[2])
    holidays = _holidays_from([args[0], args[1], args[2]], ctx) \
        if unit == "workday" else set()
    return _shift(when, count, unit, holidays)


@func("DATEDIFF", 2, 3, "Date & time",
      "DATEDIFF(from, to, [unit]) whole units between two moments. "
      "Default unit is day.")
def _f_datediff(args, ctx):
    start = as_date(args[0], ctx)
    end = as_date(args[1], ctx)
    unit = _norm_unit(args[2]) if len(args) > 2 else "day"
    if unit == "day":
        return (end.date() - start.date()).days
    if unit == "week":
        return (end.date() - start.date()).days // 7
    if unit in ("hour", "minute", "second"):
        seconds = (end - start).total_seconds()
        divisor = {"second": 1.0, "minute": 60.0, "hour": 3600.0}[unit]
        return int(seconds / divisor)
    months = (end.year - start.year) * 12 + (end.month - start.month)
    if months > 0 and end.day < start.day:
        months -= 1
    elif months < 0 and end.day > start.day:
        months += 1
    if unit == "month":
        return months
    if unit == "quarter":
        return int(months / 3)
    return int(months / 12)


@func("DATEVALUE", 1, 1, "Date & time",
      "DATEVALUE(text) parses 2026-10-13, 2026/10/13 or 13/10/2026.")
def _f_datevalue(args, ctx):
    value = args[0]
    if isinstance(value, (dt.datetime, dt.date)):
        return as_date(value, ctx)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return as_date(value, ctx)
    return as_date(as_text(value), ctx)


@func("EOMONTH", 1, 2, "Date & time",
      "Last day of the month n months away; EOMONTH(d) is this month's end.")
def _f_eomonth(args, ctx):
    when = as_date(args[0], ctx).replace(day=1)
    months = as_int(args[1]) if len(args) > 1 else 0
    target = _add_months(when, months)
    return target.replace(day=_month_len(target.year, target.month))


@func("EDATE", 2, 2, "Date & time",
      "Same day n months later, clamped to the end of a shorter month.")
def _f_edate(args, ctx):
    return _add_months(as_date(args[0], ctx), as_int(args[1]))


@func("WORKDAY", 2, 3, "Date & time",
      "WORKDAY(start, days, [holidays]) the working day n days away, "
      "skipping Saturdays, Sundays and any holidays given.")
def _f_workday(args, ctx):
    when = as_date(args[0], ctx)
    return _shift_workday(when, as_int(args[1]), _holidays_from(args, ctx))


@func("NETWORKDAYS", 2, 3, "Date & time",
      "NETWORKDAYS(from, to, [holidays]) working days between two dates, "
      "counting both ends.")
def _f_networkdays(args, ctx):
    start = as_date(args[0], ctx).date()
    end = as_date(args[1], ctx).date()
    if start > end:
        start, end = end, start
    if (end - start).days > 36600:
        raise FormulaError("NETWORKDAYS range is longer than 100 years")
    holidays = _holidays_from(args, ctx)
    total = 0
    probe = start
    while probe <= end:
        if probe.weekday() < 5 and probe not in holidays:
            total += 1
        probe = probe + dt.timedelta(days=1)
    return total


@func("DATESTR", 1, 2, "Date & time",
      "DATESTR(date, [format]) formats with strftime. "
      "Default %Y-%m-%d %H:%M:%S.")
def _f_datestr(args, ctx):
    when = as_date(args[0], ctx)
    pattern = as_text(args[1]) if len(args) > 1 else "%Y-%m-%d %H:%M:%S"
    try:
        return when.strftime(pattern)
    except ValueError as exc:
        raise FormulaError("bad date format %r: %s" % (pattern, exc))


@func("TZ", 2, 2, "Date & time",
      "TZ(date, zone) converts a moment into another zone, e.g. Asia/Bangkok, "
      "UTC or +07:00.")
def _f_tz(args, ctx):
    when = as_date(args[0], ctx)
    target = resolve_timezone(as_text(args[1]))
    if when.tzinfo is None:
        when = when.replace(tzinfo=ctx.tz)
    return when.astimezone(target)


@func("TZNOW", 0, 1, "Date & time",
      "TZNOW() is now in the active zone; TZNOW(zone) shows that same "
      "moment in another zone, e.g. TZNOW('Asia/Bangkok').")
def _f_tznow(args, ctx):
    zone = resolve_timezone(as_text(args[0])) if args else ctx.tz
    # Converted from ctx.now rather than read from the clock again, so it
    # agrees with NOW() and stays reproducible when a caller pins the time.
    return ctx.now.astimezone(zone)


@func("UNIX", 1, 1, "Date & time", "Seconds since 1970-01-01.")
def _f_unix(args, ctx):
    return int(as_date(args[0], ctx).timestamp())


@func("FROMUNIX", 1, 1, "Date & time", "Builds a date from Unix seconds.")
def _f_fromunix(args, ctx):
    return dt.datetime.fromtimestamp(float(as_number(args[0])), tz=ctx.tz)


# -- cron: the "time formula" that names when something should run --------

_CRON_MONTHS = {"JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6,
                "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11,
                "DEC": 12}
_CRON_DAYS = {"SUN": 0, "MON": 1, "TUE": 2, "WED": 3, "THU": 4, "FRI": 5,
              "SAT": 6}
_CRON_BOUNDS = ((0, 59), (0, 23), (1, 31), (1, 12), (0, 6))
_CRON_LABELS = ("minute", "hour", "day", "month", "weekday")


class _CronSpec:
    __slots__ = ("fields", "unrestricted")

    def __init__(self, fields, unrestricted):
        self.fields = fields
        self.unrestricted = unrestricted


def _cron_token(text: str, names, is_weekday: bool) -> int:
    key = text.strip().upper()
    if names and key in names:
        return names[key]
    body = key[1:] if key[:1] in ("+", "-") and key[1:] else key
    if not body.isdigit():
        raise FormulaError("cron field %r is not a number or name" % text)
    value = int(key)
    if is_weekday and value == 7:
        return 0
    return value


def _cron_field(raw: str, index: int) -> set:
    lo, hi = _CRON_BOUNDS[index]
    label = _CRON_LABELS[index]
    names = _CRON_MONTHS if index == 3 else (_CRON_DAYS if index == 4 else None)
    is_weekday = index == 4
    values = set()
    for part in raw.split(","):
        part = part.strip()
        if part == "":
            raise FormulaError("cron %s field has an empty entry" % label)
        step = 1
        if "/" in part:
            part, _, step_text = part.partition("/")
            step_text = step_text.strip()
            if not step_text.isdigit() or int(step_text) <= 0:
                raise FormulaError(
                    "cron %s step must be a positive number" % label)
            step = int(step_text)
        if part == "*":
            start, end = lo, hi
        elif "-" in part:
            left, _, right = part.partition("-")
            start = _cron_token(left, names, is_weekday)
            end = _cron_token(right, names, is_weekday)
        else:
            start = end = _cron_token(part, names, is_weekday)
        if start < lo or end > hi:
            raise FormulaError(
                "cron %s must be between %d and %d" % (label, lo, hi))
        if start <= end:
            values.update(range(start, end + 1, step))
        elif is_weekday:
            # 5-7 means Friday through Sunday: wrap past the end.
            values.update(range(start, hi + 1))
            values.update(range(lo, end + 1))
        else:
            raise FormulaError("cron %s range is backwards" % label)
    return values


def parse_cron(expr: Any) -> _CronSpec:
    text = as_text(expr).strip()
    fields = text.split()
    if len(fields) != 5:
        raise FormulaError(
            "cron needs 5 fields: minute hour day month weekday "
            "(got %d)" % len(fields))
    return _CronSpec(
        [_cron_field(raw, i) for i, raw in enumerate(fields)],
        [raw.strip() == "*" for raw in fields],
    )


def _cron_date_ok(spec: _CronSpec, day: dt.date) -> bool:
    if day.month not in spec.fields[3]:
        return False
    dom_ok = day.day in spec.fields[2]
    # Cron numbers weekdays Sunday=0; Python numbers them Monday=0.
    dow_ok = ((day.weekday() + 1) % 7) in spec.fields[4]
    dom_free = spec.unrestricted[2]
    dow_free = spec.unrestricted[4]
    if dom_free and dow_free:
        return True
    if not dom_free and not dow_free:
        # Classic cron: when both day fields are restricted, either matches.
        return dom_ok or dow_ok
    return dom_ok if not dom_free else dow_ok


def _cron_next(spec: _CronSpec, after: dt.datetime, tz: dt.tzinfo,
               limit_days: int = 367) -> dt.datetime:
    start = after.astimezone(tz).replace(second=0, microsecond=0) \
        + dt.timedelta(minutes=1)
    minutes = sorted(spec.fields[0])
    hours = sorted(spec.fields[1])
    for offset in range(limit_days):
        day = (start + dt.timedelta(days=offset)).date()
        if not _cron_date_ok(spec, day):
            continue
        floor_hour = start.hour if offset == 0 else 0
        floor_minute = start.minute if offset == 0 else 0
        for hour in hours:
            if hour < floor_hour:
                continue
            for minute in minutes:
                if offset == 0 and hour == floor_hour and minute < floor_minute:
                    continue
                return dt.datetime(day.year, day.month, day.day,
                                   hour, minute, tzinfo=tz)
    raise FormulaError(
        "no matching time in the next %d days" % limit_days)


@func("CRON_NEXT", 1, 2, "Date & time",
      "CRON_NEXT('0 9 * * 1-5', [after]) the next moment that schedule "
      "runs, after 'after' or right now.")
def _f_cron_next(args, ctx):
    spec = parse_cron(args[0])
    after = as_date(args[1], ctx) if len(args) > 1 else ctx.now
    return _cron_next(spec, after, ctx.tz)


@func("CRON_IN", 2, 3, "Date & time",
      "CRON_IN(schedule, n, [after]) the n-th future run, counting from 1.")
def _f_cron_in(args, ctx):
    spec = parse_cron(args[0])
    count = as_int(args[1])
    if count < 1 or count > 5000:
        raise FormulaError("CRON_IN count must be between 1 and 5000")
    after = as_date(args[2], ctx) if len(args) > 2 else ctx.now
    moment = after
    for _ in range(count):
        moment = _cron_next(spec, moment, ctx.tz)
    return moment


@func("CRON_MATCH", 2, 2, "Date & time",
      "CRON_MATCH(schedule, moment) TRUE if that schedule runs then.")
def _f_cron_match(args, ctx):
    spec = parse_cron(args[0])
    when = as_date(args[1], ctx)
    if when.minute not in spec.fields[0] or when.hour not in spec.fields[1]:
        return False
    return _cron_date_ok(spec, when.date())


# --------------------------------------------------------------------------
# binary and other bases
# --------------------------------------------------------------------------

_RADIX_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def _radix(number: int, base: int, pad: int = 0) -> str:
    if not 2 <= base <= 36:
        raise FormulaError("base must be between 2 and 36")
    negative = number < 0
    remaining = abs(int(number))
    if remaining == 0:
        body = "0"
    else:
        out = []
        while remaining:
            remaining, digit = divmod(remaining, base)
            out.append(_RADIX_DIGITS[digit])
        body = "".join(reversed(out))
    if pad:
        body = body.rjust(int(pad), "0")
    return ("-" if negative else "") + body


def _radix_text(text: Any, base: int, label: str) -> int:
    body = as_text(text).strip().replace("_", "").replace(" ", "")
    negative = body.startswith("-")
    if negative:
        body = body[1:]
    prefixes = {2: "0b", 8: "0o", 16: "0x"}
    prefix = prefixes.get(base, "")
    if prefix and body.lower().startswith(prefix):
        body = body[len(prefix):]
    if body == "":
        raise FormulaError("%s needs digits" % label)
    allowed = _RADIX_DIGITS[:base]
    if any(char.upper() not in allowed for char in body):
        raise FormulaError("%r is not a base-%d number"
                           % (as_text(text), base))
    value = int(body, base)
    return -value if negative else value


@func("BIN", 1, 2, "Binary",
      "BIN(n) in binary; BIN(n, bits) pads to that many bits.")
def _f_bin(args, ctx):
    return _radix(as_int(args[0]), 2,
                  as_int(args[1]) if len(args) > 1 else 0)


@func("OCT", 1, 2, "Binary", "Octal, optionally padded to n digits.")
def _f_oct(args, ctx):
    return _radix(as_int(args[0]), 8,
                  as_int(args[1]) if len(args) > 1 else 0)


@func("HEX", 1, 2, "Binary", "Upper-case hexadecimal, optionally padded.")
def _f_hex(args, ctx):
    return _radix(as_int(args[0]), 16,
                  as_int(args[1]) if len(args) > 1 else 0)


@func("BASE", 2, 3, "Binary",
      "BASE(n, base, [digits]) any base from 2 to 36.")
def _f_base(args, ctx):
    base = as_int(args[1])
    pad = as_int(args[2]) if len(args) > 2 else 0
    if not 2 <= base <= 36:
        raise FormulaError("base must be between 2 and 36")
    return _radix(as_int(args[0]), base, pad)


@func("BIN2DEC", 1, 1, "Binary", "BIN2DEC('1010') is 10.")
def _f_bin2dec(args, ctx):
    return _radix_text(args[0], 2, "BIN2DEC")


@func("OCT2DEC", 1, 1, "Binary", "OCT2DEC('17') is 15.")
def _f_oct2dec(args, ctx):
    return _radix_text(args[0], 8, "OCT2DEC")


@func("HEX2DEC", 1, 1, "Binary", "HEX2DEC('FF') is 255.")
def _f_hex2dec(args, ctx):
    return _radix_text(args[0], 16, "HEX2DEC")


@func("DEC2BIN", 1, 2, "Binary", "DEC2BIN(n, [bits]). Same as BIN.")
def _f_dec2bin(args, ctx):
    return _radix(as_int(args[0]), 2,
                  as_int(args[1]) if len(args) > 1 else 0)


@func("DEC2OCT", 1, 2, "Binary", "DEC2OCT(n, [digits]). Same as OCT.")
def _f_dec2oct(args, ctx):
    return _radix(as_int(args[0]), 8,
                  as_int(args[1]) if len(args) > 1 else 0)


@func("DEC2HEX", 1, 2, "Binary", "DEC2HEX(n, [digits]). Same as HEX.")
def _f_dec2hex(args, ctx):
    return _radix(as_int(args[0]), 16,
                  as_int(args[1]) if len(args) > 1 else 0)


def _bit_args(args, count: int) -> List[int]:
    values = [as_int(a) for a in _flatten(args)]
    if len(values) < count:
        raise FormulaError("needs at least %d whole numbers" % count)
    return values


@func("BITAND", 2, None, "Binary", "Bitwise AND of every argument.")
def _f_bitand(args, ctx):
    values = _bit_args(args, 2)
    out = values[0]
    for value in values[1:]:
        out &= value
    return out


@func("BITOR", 2, None, "Binary", "Bitwise OR of every argument.")
def _f_bitor(args, ctx):
    values = _bit_args(args, 2)
    out = values[0]
    for value in values[1:]:
        out |= value
    return out


@func("BITXOR", 2, None, "Binary",
      "Bitwise exclusive OR. (The caret ^ is exponent, not xor.)")
def _f_bitxor(args, ctx):
    values = _bit_args(args, 2)
    out = values[0]
    for value in values[1:]:
        out ^= value
    return out


@func("BITNOT", 1, 1, "Binary", "Inverts every bit: NOT x is -x - 1.")
def _f_bitnot(args, ctx):
    return ~as_int(args[0])


def _shift_count(args, index: int) -> int:
    count = as_int(args[index])
    if count < 0 or count > 63:
        raise FormulaError("shift count must be between 0 and 63")
    return count


@func("SHL", 2, 2, "Binary", "SHL(n, bits) shifts left, filling with zeros.")
def _f_shl(args, ctx):
    return as_int(args[0]) << _shift_count(args, 1)


@func("SHR", 2, 2, "Binary", "SHR(n, bits) shifts right.")
def _f_shr(args, ctx):
    return as_int(args[0]) >> _shift_count(args, 1)


@func("GETBIT", 2, 2, "Binary", "GETBIT(n, i) is bit i, 0 or 1.")
def _f_getbit(args, ctx):
    index = _shift_count(args, 1)
    return (as_int(args[0]) >> index) & 1


@func("POPCOUNT", 1, 1, "Binary", "How many bits are set.")
def _f_popcount(args, ctx):
    value = as_int(args[0])
    if value < 0:
        value &= (1 << 64) - 1
    return bin(value).count("1")


@func("BITSTR", 1, 2, "Binary",
      "BITSTR(n, [width]) two's-complement binary padded to width "
      "(default 8).")
def _f_bitstr(args, ctx):
    signed = as_int(args[0])
    width = as_int(args[1]) if len(args) > 1 else 8
    if width < 1 or width > 64:
        raise FormulaError("width must be between 1 and 64")
    value = signed + (1 << width) if signed < 0 else signed
    if value < 0 or value >= (1 << width):
        raise FormulaError("%d does not fit in %d bits" % (signed, width))
    return format(value, "0%db" % width)


@func("TWOSCOMP", 1, 2, "Binary",
      "TWOSCOMP(n, [width]) reads the low width bits as signed "
      "(default 8).")
def _f_twoscomp(args, ctx):
    value = as_int(args[0])
    width = as_int(args[1]) if len(args) > 1 else 8
    if width < 1 or width > 64:
        raise FormulaError("width must be between 1 and 64")
    value &= (1 << width) - 1
    if value >> (width - 1):
        value -= (1 << width)
    return value


# --------------------------------------------------------------------------
# public API
# --------------------------------------------------------------------------

def _run(formula: Any, cells, variables, tz, now) -> Any:
    if not isinstance(formula, str):
        raise FormulaError("formula must be text")
    if not formula.strip():
        raise FormulaError("empty formula")
    tokens = tokenize(formula)
    node = Parser(tokens).parse()
    context = Context(cells=cells, variables=variables, tz=tz, now=now)
    return _eval(node, context)


def evaluate(formula: Any, cells: Optional[Dict[str, Any]] = None,
             variables: Optional[Dict[str, Any]] = None,
             tz: Optional[str] = None,
             now: Optional[dt.datetime] = None) -> Result:
    """Evaluate one formula. Never raises: a bad formula is a result that
    says why, because the caller is a text box someone is still typing in."""
    try:
        value = _run(formula, cells, variables, tz, now)
        return Result(True, _jsonable(value), _kind_of(value), _display(value))
    except FormulaError as exc:
        return Result(False, None, "error", "#ERROR: %s" % exc,
                      exc.message, exc.position)
    except RecursionError:
        message = "formula is nested too deeply"
        return Result(False, None, "error", "#ERROR: %s" % message,
                      message, None)
    except Exception as exc:                       # noqa: BLE001
        # One odd input must not take the endpoint down. Report it, keep it
        # visible as an error, and let the traceback go to the server log.
        message = "internal error: %s: %s" % (type(exc).__name__, exc)
        return Result(False, None, "error", "#ERROR: %s" % message,
                      message, None)


def evaluate_many(formulas: Optional[Sequence[Any]],
                  cells: Optional[Dict[str, Any]] = None,
                  variables: Optional[Dict[str, Any]] = None,
                  tz: Optional[str] = None,
                  now: Optional[dt.datetime] = None) -> Dict[str, Any]:
    """Evaluate a batch against one clock, so a panel of related formulas
    never disagrees with itself about what time it is."""
    items = list(formulas) if formulas else []
    if now is None:
        try:
            now = dt.datetime.now(resolve_timezone(tz or DEFAULT_TZ))
        except FormulaError:
            # An unknown zone is reported once per formula by evaluate(),
            # which is more useful than one opaque failure.
            now = None
    results = [evaluate(item, cells, variables, tz, now) for item in items]
    return {
        "ok": all(item.ok for item in results),
        "results": [item.to_dict() for item in results],
    }


def function_catalog() -> List[Dict[str, Any]]:
    """The whole function reference, grouped, for the UI to render -- so the
    help panel cannot drift away from what the engine actually has."""
    groups: Dict[str, List[Dict[str, str]]] = {}
    for key in sorted(_FUNCTIONS):
        spec = _FUNCTIONS[key]
        if spec.max_args is None:
            arity = "at least %d" % spec.min_args
        elif spec.min_args == spec.max_args:
            arity = str(spec.min_args)
        else:
            arity = "%d to %d" % (spec.min_args, spec.max_args)
        groups.setdefault(spec.group, []).append({
            "name": key,
            "args": arity,
            "doc": spec.doc,
        })
    return [{"group": name, "functions": groups[name]}
            for name in sorted(groups)]
