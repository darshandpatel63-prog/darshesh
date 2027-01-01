"""દર્શેશ કમ્પાઇલર — વૃક્ષ (AST) ને બાઇટકોડમાં ફેરવે છે.

Stack machine bytecode: each instruction is (op, arg, line).
"""
from __future__ import annotations

from dataclasses import dataclass

from . import ast_nodes as A


@dataclass
class Code:
    name: str
    params: list
    instrs: list        # [(op, arg, line), ...]
    consts: list
    names: list


class _Builder:
    def __init__(self, name: str, params=()):
        self.name = name
        self.params = list(params)
        self.instrs: list = []
        self.consts: list = []
        self.names: list = []

    def const(self, v) -> int:
        self.consts.append(v)
        return len(self.consts) - 1

    def name_idx(self, n: str) -> int:
        if n in self.names:
            return self.names.index(n)
        self.names.append(n)
        return len(self.names) - 1

    def emit(self, op: str, arg=None, line: int = 0) -> int:
        self.instrs.append([op, arg, line])
        return len(self.instrs) - 1

    def patch(self, at: int, target: int) -> None:
        self.instrs[at][1] = target

    def here(self) -> int:
        return len(self.instrs)

    def build(self) -> Code:
        return Code(self.name, self.params, [tuple(i) for i in self.instrs],
                    self.consts, self.names)


def compile_program(stmts) -> Code:
    b = _Builder("<મુખ્ય>")
    _block(b, stmts)
    b.emit("HALT", None, 0)
    return b.build()


def _block(b: _Builder, stmts) -> None:
    for s in stmts:
        _stmt(b, s)


def _stmt(b: _Builder, s) -> None:
    if isinstance(s, A.Let):
        _expr(b, s.value)
        b.emit("STORE", b.name_idx(s.name), s.line)

    elif isinstance(s, A.ExprStmt):
        _expr(b, s.expr)
        b.emit("POP", None, s.line)

    elif isinstance(s, A.If):
        _expr(b, s.cond)
        jf = b.emit("JMPF", None, s.line)
        _block(b, s.then)
        if s.orelse:
            j = b.emit("JMP", None, s.line)
            b.patch(jf, b.here())
            _block(b, s.orelse)
            b.patch(j, b.here())
        else:
            b.patch(jf, b.here())

    elif isinstance(s, A.While):
        start = b.here()
        _expr(b, s.cond)
        jf = b.emit("JMPF", None, s.line)
        _block(b, s.body)
        b.emit("JMP", start, s.line)
        b.patch(jf, b.here())

    elif isinstance(s, A.ForEach):
        _expr(b, s.iterable)
        b.emit("ITER", None, s.line)
        start = b.here()
        jx = b.emit("NEXT", None, s.line)      # exhausted -> jump (iterator popped)
        b.emit("STORE", b.name_idx(s.var), s.line)
        _block(b, s.body)
        b.emit("JMP", start, s.line)
        b.patch(jx, b.here())

    elif isinstance(s, A.Func):
        fb = _Builder(s.name, s.params)
        _block(fb, s.body)
        fb.emit("PUSH", fb.const(None), s.line)   # implicit return
        fb.emit("RET", None, s.line)
        b.emit("MAKE_FUNC", b.const(fb.build()), s.line)
        b.emit("STORE", b.name_idx(s.name), s.line)

    elif isinstance(s, A.Class):
        methods = {}
        for m in s.methods:
            mb = _Builder(m.name, m.params)
            _block(mb, m.body)
            mb.emit("PUSH", mb.const(None), m.line)
            mb.emit("RET", None, m.line)
            methods[m.name] = mb.build()
        spec = {"name": s.name, "methods": methods}
        b.emit("MAKE_CLASS", b.const(spec), s.line)
        b.emit("STORE", b.name_idx(s.name), s.line)

    elif isinstance(s, A.SetMember):
        _expr(b, s.object)
        _expr(b, s.value)
        b.emit("SET", b.const(s.name), s.line)

    elif isinstance(s, A.Return):
        if s.value is None:
            b.emit("PUSH", b.const(None), s.line)
        else:
            _expr(b, s.value)
        b.emit("RET", None, s.line)

    else:  # pragma: no cover - defensive
        raise ValueError(f"આ વાક્ય કમ્પાઇલ ન થાય: {s!r}")


def _expr(b: _Builder, e) -> None:
    if isinstance(e, (A.Number, A.String, A.Bool)):
        b.emit("PUSH", b.const(e.value), e.line)

    elif isinstance(e, A.Null):
        b.emit("PUSH", b.const(None), e.line)

    elif isinstance(e, A.Name):
        b.emit("LOAD", b.name_idx(e.name), e.line)

    elif isinstance(e, A.ListLit):
        for it in e.items:
            _expr(b, it)
        b.emit("LIST", len(e.items), e.line)

    elif isinstance(e, A.MapLit):
        for k, v in e.pairs:
            b.emit("PUSH", b.const(k), e.line)
            _expr(b, v)
        b.emit("MAP", len(e.pairs), e.line)

    elif isinstance(e, A.UnOp):
        _expr(b, e.operand)
        b.emit("UN", e.op, e.line)

    elif isinstance(e, A.BinOp):
        if e.op == "અને":
            _expr(b, e.left)
            j = b.emit("JMPF_POP", None, e.line)
            _expr(b, e.right)
            b.emit("BOOL", None, e.line)
            j2 = b.emit("JMP", None, e.line)
            b.patch(j, b.here())
            b.emit("PUSH", b.const(False), e.line)
            b.patch(j2, b.here())
        elif e.op == "અથવા":
            _expr(b, e.left)
            j = b.emit("JMPT_POP", None, e.line)
            _expr(b, e.right)
            b.emit("BOOL", None, e.line)
            j2 = b.emit("JMP", None, e.line)
            b.patch(j, b.here())
            b.emit("PUSH", b.const(True), e.line)
            b.patch(j2, b.here())
        else:
            _expr(b, e.left)
            _expr(b, e.right)
            b.emit("BIN", e.op, e.line)

    elif isinstance(e, A.Call):
        if isinstance(e.callee, A.Name):
            for a in e.args:
                _expr(b, a)
            b.emit("CALL", (b.name_idx(e.callee.name), len(e.args)), e.line)
        elif isinstance(e.callee, A.Member):
            _expr(b, e.callee.object)
            for a in e.args:
                _expr(b, a)
            b.emit("CALL_METHOD", (b.const(e.callee.name), len(e.args)), e.line)
        else:
            raise ValueError("આ પ્રકારનું કામ બોલાવી ન શકાય.")

    elif isinstance(e, A.Member):
        _expr(b, e.object)
        b.emit("GET", b.const(e.name), e.line)

    elif isinstance(e, A.New):
        b.emit("LOAD", b.name_idx(e.class_name), e.line)
        for a in e.args:
            _expr(b, a)
        b.emit("NEW", len(e.args), e.line)

    else:  # pragma: no cover - defensive
        raise ValueError(f"આ ભાગ કમ્પાઇલ ન થાય: {e!r}")
