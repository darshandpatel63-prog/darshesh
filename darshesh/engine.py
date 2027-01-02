"""દર્શેશ ભૂલ એન્જિન — એક જ વારમાં બધી ભૂલો, અને ફેરફાર થયેલી લીટીઓ જ ફરી વંચાય.

Error engine:
  * every line is hashed, so unchanged lines are never re-lexed (the token cache);
  * the parser recovers at statement boundaries, so one pass reports all syntax errors;
  * a name check reports every unknown name, with a suggestion;
  * a line that could not be read is skipped by the name check, so one mistake
    never turns into a pile of false errors.
"""
from __future__ import annotations

import difflib
import hashlib
from dataclasses import dataclass, field

from . import ast_nodes as A
from .lexer import Token, lex_line
from .parser import parse

BUILTINS = {"લખો", "લંબાઈ", "ઉમેરો", "કાઢો", "કી", "શબ્દ", "ચિત્રફલક", "ધ્વનિફલક", "પાનું"}


@dataclass
class Issue:
    line: int
    col: int
    message: str
    hint: str | None = None
    kind: str = "ભૂલ"

    def sort_key(self):
        return (self.line, self.col)


@dataclass
class CheckResult:
    errors: list = field(default_factory=list)
    re_read: list = field(default_factory=list)
    reused: int = 0
    statements: list = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


# --------------------------------------------------------------------------
# name check
# --------------------------------------------------------------------------

def _collect(stmts, scope: set) -> None:
    for s in stmts:
        if isinstance(s, (A.Let, A.Func, A.Class)):
            scope.add(s.name)


def _check_block(stmts, outer: set, errors: list) -> None:
    scope = set(outer)
    _collect(stmts, scope)
    for s in stmts:
        _check_stmt(s, scope, errors)


def _check_stmt(s, scope: set, errors: list) -> None:
    if isinstance(s, A.Let):
        _check_expr(s.value, scope, errors)
    elif isinstance(s, A.ExprStmt):
        _check_expr(s.expr, scope, errors)
    elif isinstance(s, A.If):
        _check_expr(s.cond, scope, errors)
        _check_block(s.then, scope, errors)
        _check_block(s.orelse, scope, errors)
    elif isinstance(s, A.While):
        _check_expr(s.cond, scope, errors)
        _check_block(s.body, scope, errors)
    elif isinstance(s, A.ForEach):
        _check_expr(s.iterable, scope, errors)
        _check_block(s.body, scope | {s.var}, errors)
    elif isinstance(s, A.Func):
        _check_block(s.body, scope | set(s.params), errors)
    elif isinstance(s, A.Class):
        for m in s.methods:
            _check_block(m.body, scope | set(m.params) | {"સ્વ"}, errors)
    elif isinstance(s, A.SetMember):
        _check_expr(s.object, scope, errors)
        _check_expr(s.value, scope, errors)
    elif isinstance(s, A.Return) and s.value is not None:
        _check_expr(s.value, scope, errors)


MAX_EXPR_DEPTH = 200


def _check_expr(e, scope: set, errors: list, depth: int = 0) -> None:
    if depth > MAX_EXPR_DEPTH:
        errors.append(Issue(e.line, 1, "આ અભિવ્યક્તિ ઘણી લાંબી છે (મર્યાદા 200).",
                            "લીટીને નાના ટુકડામાં તોડો.", kind="રચના"))
        return
    if isinstance(e, A.Name):
        if e.name not in scope:
            near = difflib.get_close_matches(e.name, sorted(scope), n=1, cutoff=0.5)
            hint = f"શું તમે '{near[0]}' કહેવા માંગતા હતા?" if near else None
            errors.append(Issue(e.line, 1, f"'{e.name}' ક્યાંય બનાવ્યું નથી.", hint,
                                kind="નામ"))
    elif isinstance(e, A.BinOp):
        _check_expr(e.left, scope, errors, depth + 1)
        _check_expr(e.right, scope, errors, depth + 1)
    elif isinstance(e, A.UnOp):
        _check_expr(e.operand, scope, errors, depth + 1)
    elif isinstance(e, A.Call):
        if isinstance(e.callee, A.Name):
            if e.callee.name not in scope:
                near = difflib.get_close_matches(e.callee.name, sorted(scope), n=1, cutoff=0.5)
                hint = f"શું તમે '{near[0]}' કહેવા માંગતા હતા?" if near else None
                errors.append(Issue(e.line, 1, f"'{e.callee.name}' નામનું કામ (function) મળ્યું નથી.",
                                    hint, kind="નામ"))
        else:
            _check_expr(e.callee, scope, errors, depth + 1)
        for a in e.args:
            _check_expr(a, scope, errors, depth + 1)
    elif isinstance(e, A.Member):
        _check_expr(e.object, scope, errors, depth + 1)
    elif isinstance(e, A.New):
        if e.class_name not in scope:
            errors.append(Issue(e.line, 1, f"'{e.class_name}' નામનો વર્ગ મળ્યો નથી.",
                                None, kind="નામ"))
        for a in e.args:
            _check_expr(a, scope, errors, depth + 1)
    elif isinstance(e, A.ListLit):
        for it in e.items:
            _check_expr(it, scope, errors, depth + 1)
    elif isinstance(e, A.MapLit):
        for _, v in e.pairs:
            _check_expr(v, scope, errors, depth + 1)


def check_names(stmts) -> list:
    errors: list = []
    _check_block(stmts, set(BUILTINS), errors)
    return errors


# --------------------------------------------------------------------------
# engine
# --------------------------------------------------------------------------

class Engine:
    """Keeps a per-line token cache between checks (the incremental part)."""

    def __init__(self) -> None:
        self._cache: dict[str, list[Token]] = {}

    @staticmethod
    def _hash(line: str) -> str:
        return hashlib.sha1(line.encode("utf-8")).hexdigest()[:16]

    def check(self, source: str, full: bool = False) -> CheckResult:
        lines = source.split("\n")
        issues: list[Issue] = []
        re_read: list[int] = []
        bad_lines: set[int] = set()
        tokens: list[Token] = []

        for idx, line in enumerate(lines, 1):
            h = self._hash(line)
            cached = None if full else self._cache.get(h)
            if cached is None:
                toks, lex_errors = lex_line(line, idx)
                self._cache[h] = toks
                re_read.append(idx)
                for e in lex_errors:
                    issues.append(Issue(e.line, e.col, e.message, e.hint, kind="લખાણ"))
                    bad_lines.add(e.line)
            else:
                toks = [Token(t.kind, t.value, idx, t.col) for t in cached]
            tokens.extend(toks)
            tokens.append(Token("NEWLINE", None, idx, len(line) + 1))

        tokens.append(Token("EOF", None, len(lines), 0))

        stmts, parse_errors = parse(tokens)
        for e in parse_errors:
            if e.line in bad_lines:          # એ જ લીટીની લખાણ ભૂલ ફરી ન દેખાય
                continue
            issues.append(Issue(e.line, e.col, e.message, e.hint, kind="રચના"))
            bad_lines.add(e.line)

        for e in check_names(stmts):
            if e.line not in bad_lines:
                issues.append(e)

        issues.sort(key=lambda i: i.sort_key())
        return CheckResult(errors=issues, re_read=re_read,
                           reused=len(lines) - len(re_read), statements=stmts)


# --------------------------------------------------------------------------
# formatting
# --------------------------------------------------------------------------

def format_issues(source: str, issues: list[Issue], width: int = 3) -> str:
    """Render errors the way the design document shows them."""
    lines = source.split("\n")
    out = []
    for n, e in enumerate(issues, 1):
        out.append(f"ભૂલ {n}/{len(issues)} (લીટી {e.line}): {e.message}")
        if 1 <= e.line <= len(lines):
            out.append(f"  {e.line:>{width}} | {lines[e.line - 1]}")
        if e.hint:
            out.append(f"      સૂચન: {e.hint}")
        out.append("")
    return "\n".join(out).rstrip()
