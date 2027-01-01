"""દર્શેશ બાઇટકોડ યંત્ર (VM) — તબક્કો 2.

Runs the bytecode produced by compiler.py on a small stack machine.
Same rules as the tree-walking evaluator (interpreter.py), same error messages.
"""
from __future__ import annotations

from .compiler import Code
from .errors import DarsheshRuntimeError
from .interpreter import PRINT, Env
from .ops import binop, show, truthy


class Closure:
    __slots__ = ("code", "env")

    def __init__(self, code: Code, env: Env):
        self.code = code
        self.env = env


class Frame:
    __slots__ = ("code", "ip", "env", "stack")

    def __init__(self, code: Code, env: Env):
        self.code = code
        self.ip = 0
        self.env = env
        self.stack: list = []


class VM:
    MAX_STEPS = 2_000_000
    MAX_CALL_DEPTH = 80

    def __init__(self, output=None):
        self.lines: list[str] = []
        self.output = output if output is not None else self.lines.append
        self.globals = Env()
        self.globals.declare("લખો", PRINT)
        self.steps = 0

    def run(self, code: Code) -> None:
        frames = [Frame(code, self.globals)]

        while frames:
            f = frames[-1]
            ins = f.code.instrs

            if f.ip >= len(ins):                     # end of a function body
                frames.pop()
                if frames:
                    frames[-1].stack.append(None)
                continue

            op, arg, line = ins[f.ip]
            f.ip += 1

            self.steps += 1
            if self.steps > self.MAX_STEPS:
                raise DarsheshRuntimeError(line, "પ્રોગ્રામ ઘણો લાંબો ચાલ્યો — અટકાવ્યો.",
                                           "લૂપ ક્યારે પૂરો થશે તે તપાસો.")

            if op == "PUSH":
                f.stack.append(f.code.consts[arg])

            elif op == "LOAD":
                f.stack.append(f.env.get(f.code.names[arg], line))

            elif op == "STORE":
                f.env.assign(f.code.names[arg], f.stack.pop())

            elif op == "POP":
                f.stack.pop()

            elif op == "BIN":
                right = f.stack.pop()
                left = f.stack.pop()
                f.stack.append(binop(arg, left, right, line))

            elif op == "UN":
                v = f.stack.pop()
                if arg == "-":
                    if isinstance(v, bool) or not isinstance(v, (int, float)):
                        raise DarsheshRuntimeError(line, "'-' માટે સંખ્યા જોઈએ.")
                    f.stack.append(-v)
                else:
                    f.stack.append(not truthy(v))

            elif op == "BOOL":
                f.stack[-1] = truthy(f.stack[-1])

            elif op == "JMP":
                f.ip = arg

            elif op == "JMPF":
                if not truthy(f.stack.pop()):
                    f.ip = arg

            elif op == "JMPF_POP":
                if not truthy(f.stack.pop()):
                    f.ip = arg

            elif op == "JMPT_POP":
                if truthy(f.stack.pop()):
                    f.ip = arg

            elif op == "LIST":
                n = arg
                items = f.stack[-n:] if n else []
                if n:
                    del f.stack[-n:]
                f.stack.append(list(items))

            elif op == "MAP":
                n = arg
                raw = f.stack[-2 * n:] if n else []
                if n:
                    del f.stack[-2 * n:]
                f.stack.append({raw[i]: raw[i + 1] for i in range(0, len(raw), 2)})

            elif op == "ITER":
                v = f.stack.pop()
                if isinstance(v, dict):
                    v = list(v.values())
                elif not isinstance(v, (list, str)):
                    raise DarsheshRuntimeError(line, "દરેક ... માટે યાદી કે શબ્દ જોઈએ.")
                f.stack.append(iter(v))

            elif op == "NEXT":
                it = f.stack[-1]
                try:
                    f.stack.append(next(it))
                except StopIteration:
                    f.stack.pop()                    # drop the finished iterator
                    f.ip = arg

            elif op == "MAKE_FUNC":
                f.stack.append(Closure(f.code.consts[arg], f.env))

            elif op == "CALL":
                name_i, argc = arg
                name = f.code.names[name_i]
                fn = f.env.get(name, line)
                args = f.stack[-argc:] if argc else []
                if argc:
                    del f.stack[-argc:]

                if fn is PRINT:
                    self.output(" ".join(show(a) for a in args))
                    f.stack.append(None)
                elif isinstance(fn, Closure):
                    if len(args) != len(fn.code.params):
                        raise DarsheshRuntimeError(
                            line,
                            f"'{name}' ને {len(fn.code.params)} દલીલ જોઈએ, પણ {len(args)} મળી.",
                            "દલીલોની સંખ્યા મેળવો.")
                    if len(frames) >= self.MAX_CALL_DEPTH:
                        raise DarsheshRuntimeError(line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                                   "કામ પોતાને બોલાવે છે? તે તપાસો.")
                    inner = Env(fn.env)
                    for p, v in zip(fn.code.params, args):
                        inner.declare(p, v)
                    frames.append(Frame(fn.code, inner))
                else:
                    raise DarsheshRuntimeError(line, f"'{name}' કામ (function) નથી.")

            elif op == "RET":
                v = f.stack.pop() if f.stack else None
                frames.pop()
                if frames:
                    frames[-1].stack.append(v)

            elif op == "HALT":
                break

            else:  # pragma: no cover - defensive
                raise DarsheshRuntimeError(line, f"અજાણ્યો સૂચન: {op}")
