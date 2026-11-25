"""Unit tests for core/formulas.py -- correctness, date/time, binary, safety."""
import datetime as dt
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from core.formulas import (  # noqa: E402
    evaluate, evaluate_many, function_catalog, parse_cron,
)

NOW = dt.datetime(2026, 10, 13, 9, 30, 15, tzinfo=dt.timezone.utc)
TZ = "UTC"

passed = 0
failures = []


def check(label, formula, expected, cells=None, vars_=None, tz=TZ, now=NOW):
    global passed
    res = evaluate(formula, cells=cells, variables=vars_, tz=tz, now=now)
    if not res.ok:
        failures.append("%s -> ERROR %s" % (label, res.error))
        return None
    got = res.result
    if got != expected and not (
            isinstance(got, float) and isinstance(expected, float)
            and abs(got - expected) < 1e-9):
        failures.append("%s -> %r != expected %r" % (label, got, expected))
    else:
        passed += 1
    return res


def check_error(label, formula, cells=None, now=NOW, contains=None):
    global passed
    res = evaluate(formula, cells=cells, tz=TZ, now=now)
    if res.ok:
        failures.append("%s -> expected an error, got %r"
                        % (label, res.result))
        return
    if contains and contains.lower() not in (res.error or "").lower():
        failures.append("%s -> error %r lacks %r" % (label, res.error, contains))
        return
    passed += 1


# --- arithmetic and precedence -------------------------------------------
check("add", "1 + 2 * 3", 7)
check("parens", "(1 + 2) * 3", 9)
check("power right assoc", "2^3^2", 512)
check("power binds tighter than unary", "-2^2", -4)
check("negative exponent", "2^-2", 0.25)
check("float", "0.1 + 0.2", 0.3)
check("modulo", "7 % 3", 1)
check("integer result", "10 / 2", 5)
check("divide to float", "7 / 2", 3.5)
check("unary plus", "+5", 5)
check("deep parens", "((((1 + 2))))", 3)
check("scientific", "1.5e3", 1500.0)
check("hex literal", "0xFF", 255)
check("octal literal", "0o17", 15)
check("binary literal", "0b1010", 10)
check("percent is modulo", "10 % 4", 2)

# --- comparison, logic, strings ------------------------------------------
check("eq", "1 = 1", True)
check("neq", "1 <> 2", True)
check("not equal bang", "1 != 2", True)
check("lt", "2 < 3", True)
check("gte", "3 >= 3", True)
check("and", "TRUE AND FALSE", False)
check("or", "FALSE OR TRUE", True)
check("not", "NOT TRUE", False)
check("compare then and", "1 < 2 AND 3 < 4", True)
check_error("chained compare refused", "1 < 2 < 3", contains="chain")
check("concat", "'a' & 'b'", "ab")
check("concat number", "'n=' & 42", "n=42")
check("double quoted", '"he said ""hi"""', 'he said "hi"')
check("doubled single quote", "'it''s'", "it's")
check_error("unterminated text", "'abc", contains="unterminated")
check_error("empty formula", "   ", contains="empty")
check_error("division by zero", "1 / 0", contains="division by zero")
check_error("mod by zero", "1 % 0", contains="division by zero")
check_error("text in arithmetic", "'abc' + 1", contains="not a number")

# --- names, cells, ranges ------------------------------------------------
CELLS = {"A1": 10, "A2": 20, "A3": 30, "B1": 2, "C7": 99}
check("cell", "A1", 10, cells=CELLS)
check("cell arithmetic", "A1 * B1", 20, cells=CELLS)
check("blank cell is zero", "A9 + 5", 5, cells=CELLS)
check("sum range vertical", "SUM(A1:A3)", 60, cells=CELLS)
check("sum rectangle", "SUM(A1:B3)", 62, cells=CELLS)
check("sum two ranges", "SUM(A1:A3, B1)", 62, cells=CELLS)
check("average", "AVERAGE(A1:A3)", 20.0, cells=CELLS)
check("max", "MAX(A1:B1)", 10, cells=CELLS)
check("min", "MIN(A1:A3)", 10, cells=CELLS)
check("count numbers", "COUNT(A1:A9)", 3, cells=CELLS)
check("counta non blank", "COUNTA(A1:A9)", 3, cells=CELLS)
check("countblank", "COUNTBLANK(A1:A5)", 2, cells=CELLS)
check("distant cell", "C7", 99, cells=CELLS)
check_error("unknown name", "nope + 1", contains="unknown name")
check_error("not a cell key", "SUM(ZZ999999)", contains="not a cell reference",
            cells={"ZZ999999": 1})

check("variable", "rate * 2", 5, vars_={"rate": 2.5})
check_error("unknown var", "missing_thing", contains="unknown name")

# --- functions: math, aggregate, text, logic -----------------------------
check("abs", "ABS(-4)", 4)
check("round half up", "ROUND(2.5)", 3)
check("round negative", "ROUND(-2.5)", -3)
check("round digits", "ROUND(3.14159, 3)", 3.142)
check("ceil", "CEIL(2.1)", 3)
check("floor", "FLOOR(2.9)", 2)
check("sqrt", "SQRT(81)", 9)
check("log", "LOG10(1000)", 3)
check("mod excel sign", "MOD(-7, 3)", 2)
check("percent", "PERCENT(50)", 0.5)
check("fact", "FACT(5)", 120)
check("gcd", "GCD(12, 18)", 6)
check("sum list literal", "SUM([1, 2, 3])", 6)
check("product", "PRODUCT(2, 3, 4)", 24.0)
check("median", "MEDIAN(1, 2, 3)", 2)
check("stdev", "STDEV(2, 4, 4, 4, 5, 5, 7, 9)", 2.13808993529939)
check("len", "LEN('hello')", 5)
check("upper", "UPPER('ab')", "AB")
check("left", "LEFT('abcd', 2)", "ab")
check("right", "RIGHT('abcd', 2)", "cd")
check("mid", "MID('abcdef', 2, 3)", "bcd")
check("concat fn", "CONCAT('a', 1, TRUE)", "a1TRUE")
check("textjoin", 'TEXTJOIN("-", TRUE, "a", "", "b")', "a-b")
check("join", 'JOIN("/", ["x", "y"])', "x/y")
check("split", 'SPLIT("a,b,c", ",")', ["a", "b", "c"])
check("replace", "REPLACE('abcdef', 2, 3, 'XY')", "aXYef")
check("substitute", "SUBSTITUTE('a-b-c', '-', '+')", "a+b+c")
check("find", "FIND('c', 'abc')", 3)
check("find missing", "FIND('z', 'abc')", 0)
check("search case insensitive", "SEARCH('B', 'abc')", 2)
check("rept", "REPT('ab', 3)", "ababab")
check("code", "CODE('A')", 65)
check("char", "CHAR(65)", "A")
check("trim", "TRIM('  x  ')", "x")
check("proper", "PROPER('hello world')", "Hello World")
check("if true branch", "IF(1 = 1, 'yes', 'no')", "yes")
check("if false branch", "IF(1 = 2, 'yes', 'no')", "no")
check("if avoids division", "IF(A1 <> 0, 100 / A1, 0)", 10, cells=CELLS)
check("ifs", "IFS(FALSE, 1, TRUE, 2)", 2)
check("iferror recovers", "IFERROR(1 / 0, 'bad')", "bad")
check("iferror passes through", "IFERROR(7, 'bad')", 7)
check("and over range", "AND(A1 > 0, A2 > 0)", True, cells=CELLS)
check("or", "OR(FALSE, FALSE, TRUE)", True)
check("xor", "XOR(TRUE, TRUE, TRUE)", True)
check("switch", "SWITCH(2, 1, 'one', 2, 'two', 'other')", "two")
check("switch default", "SWITCH(9, 1, 'one', 'other')", "other")
check("isblank", "ISBLANK(A5)", True, cells=CELLS)
check("isnumber", "ISNUMBER(3)", True)
check("istext", "ISTEXT('x')", True)
check("typeof", "TYPEOF(3)", "number")
check("n of bool", "N(TRUE)", 1)

# --- date and time -------------------------------------------------------
check("now", "NOW()", "2026-10-13 09:30:15", now=NOW)
check("today", "TODAY()", "2026-10-13 00:00:00", now=NOW)
check("date", "DATE(2026, 10, 13)", "2026-10-13 00:00:00", now=NOW)
check("date month rollover", "DATE(2026, 13, 1)", "2027-01-01 00:00:00",
      now=NOW)
check("date day zero", "DATE(2026, 3, 0)", "2026-02-28 00:00:00", now=NOW)
check("date leap day zero", "DATE(2024, 3, 0)", "2024-02-29 00:00:00", now=NOW)
check("year", "YEAR(DATE(2026, 10, 13))", 2026, now=NOW)
check("month", "MONTH(DATE(2026, 10, 13))", 10, now=NOW)
check("day", "DAY(DATE(2026, 10, 13))", 13, now=NOW)
check("hour", "HOUR(NOW())", 9, now=NOW)
check("minute", "MINUTE(NOW())", 30, now=NOW)
check("second", "SECOND(NOW())", 15, now=NOW)
check("quarter", "QUARTER(DATE(2026, 10, 13))", 4, now=NOW)
check("weekday type 1", "WEEKDAY(DATE(2026, 10, 13))", 3, now=NOW)
check("weekday type 2", "WEEKDAY(DATE(2026, 10, 13), 2)", 2, now=NOW)
check("isoweeknum", "ISOWEEKNUM(DATE(2026, 1, 5))", 2, now=NOW)
check("weeknum sunday", "WEEKNUM(DATE(2026, 10, 13), 1)", 42, now=NOW)
check("weeknum monday", "WEEKNUM(DATE(2026, 10, 13), 2)", 42, now=NOW)
check("dateadd days", "DATEADD(DATE(2026, 10, 13), 5, 'day')",
      "2026-10-18 00:00:00", now=NOW)
check("dateadd negative", "DATEADD(DATE(2026, 10, 13), -13, 'days')",
      "2026-09-30 00:00:00", now=NOW)
check("dateadd month clamp", "DATEADD(DATE(2026, 1, 31), 1, 'month')",
      "2026-02-28 00:00:00", now=NOW)
check("dateadd quarter", "DATEADD(DATE(2026, 10, 13), 1, 'quarter')",
      "2027-01-13 00:00:00", now=NOW)
check("dateadd year leap", "DATEADD(DATE(2024, 2, 29), 1, 'year')",
      "2025-02-28 00:00:00", now=NOW)
check("dateadd hours", "DATEADD(DATE(2026, 10, 13), 26, 'hours')",
      "2026-10-14 02:00:00", now=NOW)
check("date plus number", "DATE(2026, 10, 13) + 7", "2026-10-20 00:00:00",
      now=NOW)
check("date minus date is days", "DATE(2026, 10, 20) - DATE(2026, 10, 13)",
      7.0, now=NOW)
check("datediff days", "DATEDIFF(DATE(2026, 10, 13), DATE(2026, 11, 20))",
      38, now=NOW)
check("datediff months incomplete",
      "DATEDIFF(DATE(2026, 10, 13), DATE(2026, 11, 12), 'month')", 0,
      now=NOW)
check("datediff months complete",
      "DATEDIFF(DATE(2026, 10, 13), DATE(2026, 11, 13), 'month')", 1,
      now=NOW)
check("datediff years",
      "DATEDIFF(DATE(2020, 1, 1), DATE(2026, 6, 1), 'year')", 6, now=NOW)
check("datediff hours",
      "DATEDIFF(DATE(2026, 10, 13), DATE(2026, 10, 14), 'hour')", 24,
      now=NOW)
check("eomonth", "EOMONTH(DATE(2026, 2, 5))", "2026-02-28 00:00:00", now=NOW)
check("eomonth plus", "EOMONTH(DATE(2026, 1, 5), 1)", "2026-02-28 00:00:00",
      now=NOW)
check("edate clamp", "EDATE(DATE(2026, 1, 31), 1)", "2026-02-28 00:00:00",
      now=NOW)
check("datevalue iso", "DATEVALUE('2026-10-13')", "2026-10-13 00:00:00",
      now=NOW)
check("datevalue slash", "DATEVALUE('13/10/2026')", "2026-10-13 00:00:00",
      now=NOW)
check_error("datevalue garbage", "DATEVALUE('not a date')", now=NOW,
            contains="not a date")
check("workday forward", "WORKDAY(DATE(2026, 10, 13), 3)",
      "2026-10-16 00:00:00", now=NOW)
check("workday skips weekend", "WORKDAY(DATE(2026, 10, 16), 1)",
      "2026-10-19 00:00:00", now=NOW)
check("workday holiday",
      "WORKDAY(DATE(2026, 10, 13), 1, DATE(2026, 10, 14))",
      "2026-10-15 00:00:00", now=NOW)
check("networkdays", "NETWORKDAYS(DATE(2026, 10, 12), DATE(2026, 10, 16))",
      5, now=NOW)
check("networkdays with weekend",
      "NETWORKDAYS(DATE(2026, 10, 12), DATE(2026, 10, 18))", 5, now=NOW)
check("datestr", "DATESTR(DATE(2026, 10, 13))", "2026-10-13 00:00:00",
      now=NOW)
check("datestr custom", "DATESTR(DATE(2026, 10, 13), '%d/%m/%Y')",
      "13/10/2026", now=NOW)
check("time fraction", "HMS(TIME(1, 30, 0))", "01:30:00", now=NOW)
check("hour of time", "HOUR(TIME(13, 45, 0))", 13, now=NOW)
check("unix round trip",
      "DATESTR(FROMUNIX(UNIX(DATE(2026, 10, 13))), '%Y-%m-%d')",
      "2026-10-13", now=NOW)
check("tz convert utc to bangkok",
      "DATESTR(TZ(DATE(2026, 10, 13), 'Asia/Bangkok'), '%Y-%m-%d %H:%M')",
      "2026-10-13 07:00", now=NOW)
check("tznow fixed zone", "DATESTR(TZNOW('+07:00'), '%H:%M')", "16:30",
      now=NOW)

# --- cron ----------------------------------------------------------------
check("cron match true",
      "CRON_MATCH('0 9 * * 1-5', DATE(2026, 10, 12) + TIME(9,0,0))",
      True, now=NOW)
check("cron match wrong day",
      "CRON_MATCH('0 9 * * 1-5', DATE(2026, 10, 11) + TIME(9,0,0))",
      False, now=NOW)
check("cron next weekday",
      "DATESTR(CRON_NEXT('0 9 * * 1-5'), '%Y-%m-%d %H:%M')",
      "2026-10-14 09:00", now=NOW)
check("cron next same day later",
      "DATESTR(CRON_NEXT('30 10 * * *', DATE(2026, 10, 13) + TIME(9,30,0)), '%Y-%m-%d %H:%M')",
      "2026-10-13 10:30", now=NOW)
check("cron next across midnight",
      "DATESTR(CRON_NEXT('0 0 * * *', DATE(2026, 10, 13) + TIME(23,59,0)), '%Y-%m-%d %H:%M')",
      "2026-10-14 00:00", now=NOW)
check("cron in nth", "DATESTR(CRON_IN('0 9 * * 1-5', 2), '%Y-%m-%d %H:%M')",
      "2026-10-15 09:00", now=NOW)
check("cron step",
      "CRON_MATCH('*/15 * * * *', DATE(2026, 10, 13) + TIME(9,30,0))",
      True, now=NOW)
check("cron names",
      "CRON_MATCH('0 9 * JAN MON', DATE(2026, 1, 5) + TIME(9,0,0))",
      True, now=NOW)
check_error("cron bad field count", "CRON_NEXT('* * *')", now=NOW,
            contains="5 fields")
check_error("cron bad value", "CRON_NEXT('99 * * * *')", now=NOW,
            contains="between")
check_error("cron bad step", "CRON_NEXT('*/0 * * * *')", now=NOW,
            contains="step")

# --- binary and bases ----------------------------------------------------
check("bin", "BIN(255)", "11111111")
check("bin padded", "BIN(5, 8)", "00000101")
check("bin negative", "BIN(-5)", "-101")
check("oct", "OCT(64)", "100")
check("hex", "HEX(255)", "FF")
check("hex padded", "HEX(15, 4)", "000F")
check("base", "BASE(255, 2)", "11111111")
check("base 36", "BASE(1295, 36)", "ZZ")
check("base with pad", "BASE(10, 16, 4)", "000A")
check("bin2dec", "BIN2DEC('1010')", 10)
check("bin2dec with prefix", "BIN2DEC('0b1010')", 10)
check("oct2dec", "OCT2DEC('17')", 15)
check("hex2dec", "HEX2DEC('FF')", 255)
check("hex2dec lower", "HEX2DEC('ff')", 255)
check("dec2bin", "DEC2BIN(10)", "1010")
check("dec2oct", "DEC2OCT(64)", "100")
check("dec2hex", "DEC2HEX(255)", "FF")
check("bitand", "BITAND(12, 10)", 8)
check("bitor", "BITOR(12, 10)", 14)
check("bitxor", "BITXOR(12, 10)", 6)
check("bitnot", "BITNOT(0)", -1)
check("shl", "SHL(1, 4)", 16)
check("shr", "SHR(255, 4)", 15)
check("getbit", "GETBIT(10, 1)", 1)
check("popcount", "POPCOUNT(255)", 8)
check("bitstr", "BITSTR(10, 8)", "00001010")
check("bitstr negative", "BITSTR(-1, 8)", "11111111")
check("twoscomp", "TWOSCOMP(255, 8)", -1)
check("binary chain", "BIN(HEX2DEC('1F') + 1)", "100000")
check("bitwise with cells", "BITAND(A1, B1)", 2, cells=CELLS)
check_error("shift too large", "SHL(1, 100)", contains="shift count")
check_error("bad binary text", "BIN2DEC('1012')", contains="not a base-2")
check_error("bitstr overflow", "BITSTR(300, 4)", contains="does not fit")
check_error("radix base range", "BASE(1, 99)", contains="between 2 and 36")

# --- trigonometry ---------------------------------------------------------
check("sin 0", "SIN(0)", 0)
check("sin pi/2", "SIN(PI()/2)", 1)
check("cos 0", "COS(0)", 1)
check("cos pi", "COS(PI())", -1)
check("tan pi/4", "TAN(PI()/4)", 1.0)
check("asin 1", "ASIN(1)", math.pi / 2)
check("acos 1", "ACOS(1)", 0)
check("atan 1", "ATAN(1)", math.pi / 4)
check("atan2", "ATAN2(1, 1)", math.pi / 4)
check("atan2 y axis", "ATAN2(1, 0)", math.pi / 2)
check("sinh 0", "SINH(0)", 0)
check("cosh 0", "COSH(0)", 1)
check("tanh 0", "TANH(0)", 0)
check("deg pi", "DEG(PI())", 180)
check("rad 180", "RAD(180)", math.pi)
check("degrees alias", "DEGREES(PI())", 180)
check("radians alias", "RADIANS(180)", math.pi)
check("deg then sin", "SIN(RAD(30))", 0.5)
check_error("asin out of range", "ASIN(2)", contains="between -1 and 1")
check_error("acos out of range", "ACOS(-2)", contains="between -1 and 1")

# --- safety: nothing here may reach Python --------------------------------
for hostile in ("__import__('os')", "open('/etc/passwd')", "().__class__",
                "eval('1')", "exec('x=1')", "globals()", "lambda: 1",
                "[x for x in range(3)]"):
    res = evaluate(hostile, tz=TZ, now=NOW)
    if res.ok:
        failures.append("SECURITY: %r evaluated to %r"
                        % (hostile, res.result))
    else:
        passed += 1

check_error("too deep", "(" * 200 + "1" + ")" * 200, contains="deeply")
check_error("too long", "1+" * 20000 + "1", contains="too long")

# --- API surface ---------------------------------------------------------
many = evaluate_many(["BIN(255)", "1+1", "bad("], tz=TZ, now=NOW)
if many["ok"] is not False or len(many["results"]) != 3:
    failures.append("evaluate_many: %r" % many)
else:
    passed += 1
if many["results"][0]["result"] != "11111111" or many["results"][1]["result"] != 2:
    failures.append("evaluate_many values wrong: %r" % many["results"])
else:
    passed += 1

catalog = function_catalog()
groups = {g["group"] for g in catalog}
names = {f["name"] for g in catalog for f in g["functions"]}
need_groups = {"Math", "Aggregate", "Text", "Logic", "Date & time", "Binary"}
if not need_groups <= groups:
    failures.append("catalog groups missing: %r" % (need_groups - groups))
else:
    passed += 1
need_fns = {"SUM", "IF", "DATEDIFF", "CRON_NEXT", "BITAND", "BIN2DEC", "NOW"}
if not need_fns <= names:
    failures.append("catalog functions missing: %r" % (need_fns - names))
else:
    passed += 1
if len(names) < 80:
    failures.append("catalog only has %d functions" % len(names))
else:
    passed += 1

try:
    json.dumps({"results": [r.to_dict() for r in [
        evaluate("NOW()", tz=TZ, now=NOW),
        evaluate("1/0", tz=TZ, now=NOW),
        evaluate("SUM(A1:A3)", cells=CELLS, tz=TZ, now=NOW)]]})
    passed += 1
except Exception as exc:                          # noqa: BLE001
    failures.append("results are not JSON serialisable: %s" % exc)

for bad in (None, 12345, object(), ["x"]):
    try:
        res = evaluate(bad, tz=TZ, now=NOW)
        if res.ok:
            failures.append("evaluate(%r) unexpectedly ok" % (bad,))
        else:
            passed += 1
    except Exception as exc:                      # noqa: BLE001
        failures.append("evaluate(%r) raised %s" % (bad, exc))

print("PASSED %d" % passed)
if failures:
    print("FAILED %d" % len(failures))
    for item in failures:
        print("  - " + item)
    sys.exit(1)
print("ALL FORMULA TESTS PASS  (%d functions in %d groups)"
      % (len(names), len(groups)))
