"""દર્શેશ ચલાવનારું યંત્ર (stage 1: સીધું ચલાવનારું evaluator).

The tree-walking evaluator that makes stage 1 programs actually run.
The bytecode VM (stage 2) will replace it; the language stays the same.
"""
from __future__ import annotations

from . import ast_nodes as A
from .errors import DarsheshRuntimeError
from .ops import binop, show

_show = show


class _Return(Exception):
    def __init__(self, value):
        self.value = value


class Env:
    def __init__(self, parent: "Env | None" = None):
        self.vars: dict = {}
        self.parent = parent

    def get(self, name: str, line: int):
        env = self
        while env is not None:
            if name in env.vars:
                return env.vars[name]
            env = env.parent
        raise DarsheshRuntimeError(line, f"'{name}' ક્યાંય બનાવ્યું નથી.")

    def declare(self, name: str, value) -> None:
        self.vars[name] = value

    def assign(self, name: str, value) -> None:
        """'માનો' updates the nearest existing variable, else makes a new one."""
        env = self
        while env is not None:
            if name in env.vars:
                env.vars[name] = value
                return
            env = env.parent
        self.vars[name] = value


class _Print:
    """એક જ ચિહ્ન (sentinel) — શબ્દ સાથે ભેળસેળ ન થાય."""
    __slots__ = ()


PRINT = _Print()


class UserFunc:
    __slots__ = ("params", "body", "closure")

    def __init__(self, params, body, closure):
        self.params = params
        self.body = body
        self.closure = closure


def _truthy(v) -> bool:
    return bool(v)


class Interpreter:
    MAX_STEPS = 2_000_000
    MAX_CALL_DEPTH = 80

    def __init__(self, output=None):
        self.lines: list[str] = []
        self.output = output if output is not None else self.lines.append
        self.globals = Env()
        self.globals.declare("લખો", PRINT)
        self.steps = 0
        self.call_depth = 0

    def _tick(self, line: int) -> None:
        self.steps += 1
        if self.steps > self.MAX_STEPS:
            raise DarsheshRuntimeError(line, "પ્રોગ્રામ ઘણો લાંબો ચાલ્યો — અટકાવ્યો.",
                                       "લૂપ ક્યારે પૂરો થશે તે તપાસો.")

    # ---------- program ----------
    def run(self, stmts) -> None:
        try:
            self.exec_block(stmts, self.globals)
        except _Return:
            raise DarsheshRuntimeError(0, "પાછું (return) કામની બહાર ન ચાલે.")

    def exec_block(self, stmts, env: Env) -> None:
        for s in stmts:
            self.exec_stmt(s, env)

    def exec_stmt(self, s, env: Env) -> None:
        self._tick(getattr(s, "line", 0))
        if isinstance(s, A.Let):
            env.assign(s.name, self.eval(s.value, env))
        elif isinstance(s, A.ExprStmt):
            self.eval(s.expr, env)
        elif isinstance(s, A.If):
            if _truthy(self.eval(s.cond, env)):
                self.exec_block(s.then, Env(env))
            else:
                self.exec_block(s.orelse, Env(env))
        elif isinstance(s, A.While):
            while _truthy(self.eval(s.cond, env)):
                self.exec_block(s.body, Env(env))
        elif isinstance(s, A.ForEach):
            seq = self.eval(s.iterable, env)
            if not isinstance(seq, (list, str, dict)):
                raise DarsheshRuntimeError(s.line, "દરેક ... માટે યાદી કે શબ્દ જોઈએ.")
            items = list(seq.values()) if isinstance(seq, dict) else list(seq)
            for item in items:
                inner = Env(env)
                inner.declare(s.var, item)
                self.exec_block(s.body, inner)
        elif isinstance(s, A.Func):
            env.declare(s.name, UserFunc(s.params, s.body, env))
        elif isinstance(s, A.Return):
            raise _Return(self.eval(s.value, env) if s.value is not None else None)
        else:  # pragma: no cover - defensive
            raise DarsheshRuntimeError(getattr(s, "line", 0), "આ પ્રકારનું વાક્ય હજુ નથી.")

    # ---------- expressions ----------
    def eval(self, e, env: Env):
        self._tick(getattr(e, "line", 0))
        if isinstance(e, A.Number):
            return e.value
        if isinstance(e, A.String):
            return e.value
        if isinstance(e, A.Bool):
            return e.value
        if isinstance(e, A.Null):
            return None
        if isinstance(e, A.Name):
            return env.get(e.name, e.line)
        if isinstance(e, A.ListLit):
            return [self.eval(i, env) for i in e.items]
        if isinstance(e, A.MapLit):
            return {k: self.eval(v, env) for k, v in e.pairs}
        if isinstance(e, A.UnOp):
            v = self.eval(e.operand, env)
            if e.op == "-":
                self._need_number(v, e.line, "-")
                return -v
            return not _truthy(v)
        if isinstance(e, A.BinOp):
            return self.binop(e, env)
        if isinstance(e, A.Call):
            return self.call(e, env)
        raise DarsheshRuntimeError(getattr(e, "line", 0), "આ ભાગ હજુ બન્યો નથી.")

    def binop(self, e, env: Env):
        if e.op == "અને":
            return _truthy(self.eval(e.left, env)) and _truthy(self.eval(e.right, env))
        if e.op == "અથવા":
            return _truthy(self.eval(e.left, env)) or _truthy(self.eval(e.right, env))
        return binop(e.op, self.eval(e.left, env), self.eval(e.right, env), e.line)

    def call(self, e: A.Call, env: Env):
        fn = env.get(e.name, e.line)
        args = [self.eval(a, env) for a in e.args]
        if fn is PRINT:
            self.output(" ".join(_show(a) for a in args))
            return None
        if not isinstance(fn, UserFunc):
            raise DarsheshRuntimeError(e.line, f"'{e.name}' કામ (function) નથી.")
        if len(args) != len(fn.params):
            raise DarsheshRuntimeError(
                e.line,
                f"'{e.name}' ને {len(fn.params)} દલીલ જોઈએ, પણ {len(args)} મળી.",
                "દલીલોની સંખ્યા મેળવો.")
        inner = Env(fn.closure)
        for p, v in zip(fn.params, args):
            inner.declare(p, v)
        self.call_depth += 1
        if self.call_depth > self.MAX_CALL_DEPTH:
            self.call_depth -= 1
            raise DarsheshRuntimeError(e.line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                       "કામ પોતાને બોલાવે છે? તે તપાસો.")
        try:
            self.exec_block(fn.body, inner)
        except _Return as r:
            return r.value
        finally:
            self.call_depth -= 1
        return None
