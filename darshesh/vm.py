"""દર્શેશ બાઇટકોડ યંત્ર (VM) — તબક્કો 2.

Runs the bytecode produced by compiler.py on a small stack machine.
Same rules as the tree-walking evaluator (interpreter.py), same error messages.
"""
from __future__ import annotations

from .compiler import Code
from .draw import Canvas, _num
from .sound import SoundBoard
from .web import Page
from .errors import DarsheshRuntimeError
from .ops import binop, show, truthy


class Env:
    """ચલોનું વાતાવરણ — દરેક બ્લોક અને કામનું પોતાનું."""

    __slots__ = ("vars", "parent")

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
        env = self
        while env is not None:
            if name in env.vars:
                env.vars[name] = value
                return
            env = env.parent
        self.vars[name] = value


class Builtin:
    """ભાષાનું પોતાનું કામ — લખો, લંબાઈ, ઉમેરો..."""

    __slots__ = ("name", "fn")

    def __init__(self, name: str, fn):
        self.name = name
        self.fn = fn


def _need(args, n: int, line: int, name: str) -> None:
    if len(args) != n:
        raise DarsheshRuntimeError(line, f"'{name}' ને {n} દલીલ જોઈએ, પણ {len(args)} મળી.",
                                   "દલીલોની સંખ્યા મેળવો.")


def _b_print(vm, args, line):
    vm.output(" ".join(show(a) for a in args))
    return None


def _b_len(vm, args, line):
    _need(args, 1, line, "લંબાઈ")
    v = args[0]
    if isinstance(v, (list, str, dict)):
        return len(v)
    raise DarsheshRuntimeError(line, "લંબાઈ ફક્ત યાદી, શબ્દ કે કોષ્ટક પર ચાલે.")


def _b_push(vm, args, line):
    _need(args, 2, line, "ઉમેરો")
    if not isinstance(args[0], list):
        raise DarsheshRuntimeError(line, "ઉમેરો ને પહેલી દલીલ યાદી જોઈએ.")
    args[0].append(args[1])
    return args[0]


def _b_get(vm, args, line):
    _need(args, 2, line, "કાઢો")
    seq, i = args
    if not isinstance(seq, (list, str)) or isinstance(i, bool) or not isinstance(i, int):
        raise DarsheshRuntimeError(line, "કાઢો(યાદી, ક્રમાંક) જોઈએ.")
    if i < 0 or i >= len(seq):
        raise DarsheshRuntimeError(line, "આ ક્રમાંક યાદીમાં નથી.",
                                   "ક્રમાંક 0 થી શરૂ થાય છે.")
    return seq[i]


def _b_keys(vm, args, line):
    _need(args, 1, line, "કી")
    if not isinstance(args[0], dict):
        raise DarsheshRuntimeError(line, "કી ફક્ત કોષ્ટક પર ચાલે.")
    return list(args[0].keys())


def _b_str(vm, args, line):
    _need(args, 1, line, "શબ્દ")
    return show(args[0])


def _b_sound(vm, args, line):
    if args:
        raise DarsheshRuntimeError(line, "'ધ્વનિફલક' ને કોઈ દલીલ ન જોઈએ.")
    return SoundBoard(vm.sounds)


def _b_page(vm, args, line):
    _need(args, 1, line, "પાનું")
    from .web import MAX_TEXT, _text
    title = _text(args[0], line)
    vm.page = {"શીર્ષક": title, "બ્લોક": []}
    return Page(vm.page)


def _b_canvas(vm, args, line):
    _need(args, 2, line, "ચિત્રફલક")
    w = _num(args[0], line, "ચિત્રફલક")
    h = _num(args[1], line, "ચિત્રફલક")
    if w <= 0 or h <= 0 or w > 4000 or h > 4000:
        raise DarsheshRuntimeError(line, "ચિત્રફલકનું માપ 1 થી 4000 વચ્ચે જોઈએ.")
    vm.canvas_size = (w, h)
    return Canvas(w, h, vm.shapes)


BUILTINS = {
    "લખો": _b_print,
    "લંબાઈ": _b_len,
    "ઉમેરો": _b_push,
    "કાઢો": _b_get,
    "કી": _b_keys,
    "શબ્દ": _b_str,
    "ચિત્રફલક": _b_canvas,
    "ધ્વનિફલક": _b_sound,
    "પાનું": _b_page,
}


class Closure:
    __slots__ = ("code", "env")

    def __init__(self, code: Code, env: Env):
        self.code = code
        self.env = env


class Frame:
    __slots__ = ("code", "ip", "env", "stack", "ctor")

    def __init__(self, code: Code, env: Env, ctor: bool = False):
        self.code = code
        self.ip = 0
        self.env = env
        self.stack: list = []
        self.ctor = ctor


class ClassObj:
    __slots__ = ("name", "methods", "env")

    def __init__(self, name: str, methods: dict, env: Env):
        self.name = name
        self.methods = methods
        self.env = env


class Instance:
    __slots__ = ("cls", "fields")

    def __init__(self, cls: ClassObj):
        self.cls = cls
        self.fields: dict = {}


class VM:
    MAX_STEPS = 2_000_000
    MAX_CALL_DEPTH = 80

    def __init__(self, output=None):
        self.lines: list[str] = []
        self.output = output if output is not None else self.lines.append
        self.shapes: list = []
        self.canvas_size = None
        self.sounds: list = []
        self.page = None
        self.globals = Env()
        for bname, bfn in BUILTINS.items():
            self.globals.declare(bname, Builtin(bname, bfn))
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

            elif op == "MAKE_CLASS":
                spec = f.code.consts[arg]
                f.stack.append(ClassObj(spec["name"], spec["methods"], f.env))

            elif op == "NEW":
                argc = arg
                args = f.stack[-argc:] if argc else []
                if argc:
                    del f.stack[-argc:]
                cls = f.stack.pop()
                if not isinstance(cls, ClassObj):
                    raise DarsheshRuntimeError(line, "'નવો' પછી વર્ગનું નામ જોઈએ.")
                inst = Instance(cls)
                f.stack.append(inst)
                ctor = cls.methods.get("બનાવો")
                if ctor is not None:
                    if len(args) != len(ctor.params):
                        raise DarsheshRuntimeError(
                            line,
                            f"'{cls.name}' ના બનાવો ને {len(ctor.params)} દલીલ જોઈએ, પણ {len(args)} મળી.",
                            "દલીલોની સંખ્યા મેળવો.")
                    if len(frames) >= self.MAX_CALL_DEPTH:
                        raise DarsheshRuntimeError(line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                                   "કામ પોતાને બોલાવે છે? તે તપાસો.")
                    inner = Env(cls.env)
                    inner.declare("સ્વ", inst)
                    for p, v in zip(ctor.params, args):
                        inner.declare(p, v)
                    frames.append(Frame(ctor, inner, ctor=True))

            elif op == "GET":
                name = f.code.consts[arg]
                obj = f.stack.pop()
                if isinstance(obj, Canvas):
                    raise DarsheshRuntimeError(
                        line, f"ચિત્રફલક પર '{name}' એ કામ છે — કૌંસ સાથે બોલાવો.")
                if isinstance(obj, Page):
                    raise DarsheshRuntimeError(
                        line, f"પાના પર '{name}' એ કામ છે — કૌંસ સાથે બોલાવો.")
                if isinstance(obj, SoundBoard):
                    raise DarsheshRuntimeError(
                        line, f"ધ્વનિફલક પર '{name}' એ કામ છે — કૌંસ સાથે બોલાવો.")
                if isinstance(obj, Instance):
                    if name in obj.fields:
                        f.stack.append(obj.fields[name])
                    elif name in obj.cls.methods:
                        raise DarsheshRuntimeError(
                            line, f"'{name}' એ કામ છે — કૌંસ સાથે બોલાવો: વસ્તુ.{name}()")
                    else:
                        raise DarsheshRuntimeError(line, f"'{obj.cls.name}' માં '{name}' નથી.")
                else:
                    raise DarsheshRuntimeError(line, "'.' ફક્ત વસ્તુ (object) પર ચાલે.")

            elif op == "SET":
                name = f.code.consts[arg]
                value = f.stack.pop()
                obj = f.stack.pop()
                if isinstance(obj, Instance):
                    obj.fields[name] = value
                else:
                    raise DarsheshRuntimeError(line, "'.' થી ફક્ત વસ્તુમાં કિંમત મુકાય.")

            elif op == "CALL_METHOD":
                name = f.code.consts[arg[0]]
                argc = arg[1]
                args = f.stack[-argc:] if argc else []
                if argc:
                    del f.stack[-argc:]
                obj = f.stack.pop()
                if isinstance(obj, Canvas):
                    f.stack.append(obj.call(name, args, line))
                    continue
                if isinstance(obj, Page):
                    f.stack.append(obj.call(name, args, line))
                    continue
                if isinstance(obj, SoundBoard):
                    f.stack.append(obj.call(name, args, line))
                    continue
                if not isinstance(obj, Instance):
                    raise DarsheshRuntimeError(line, "આ પ્રકારની વસ્તુ પર કામ ન ચાલે.")
                meth = obj.cls.methods.get(name)
                if meth is None:
                    raise DarsheshRuntimeError(line, f"'{obj.cls.name}' માં '{name}' નામનું કામ નથી.")
                if len(args) != len(meth.params):
                    raise DarsheshRuntimeError(
                        line,
                        f"'{name}' ને {len(meth.params)} દલીલ જોઈએ, પણ {len(args)} મળી.",
                        "દલીલોની સંખ્યા મેળવો.")
                if len(frames) >= self.MAX_CALL_DEPTH:
                    raise DarsheshRuntimeError(line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                               "કામ પોતાને બોલાવે છે? તે તપાસો.")
                inner = Env(obj.cls.env)
                inner.declare("સ્વ", obj)
                for p, v in zip(meth.params, args):
                    inner.declare(p, v)
                frames.append(Frame(meth, inner))

            elif op == "CALL":
                name_i, argc = arg
                name = f.code.names[name_i]
                fn = f.env.get(name, line)
                args = f.stack[-argc:] if argc else []
                if argc:
                    del f.stack[-argc:]

                if isinstance(fn, Builtin):
                    f.stack.append(fn.fn(self, args, line))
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
                if frames and not f.ctor:        # બનાવો નું પરિણામ ન વપરાય — વસ્તુ પહેલેથી સ્ટેક પર છે
                    frames[-1].stack.append(v)

            elif op == "HALT":
                break

            else:  # pragma: no cover - defensive
                raise DarsheshRuntimeError(line, f"અજાણ્યો સૂચન: {op}")
