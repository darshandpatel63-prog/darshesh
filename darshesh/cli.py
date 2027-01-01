"""દર્શેશ સ્ટેજ 1 કમાન્ડ લાઇન.

    python3 -m darshesh run   નમસ્તે.દર્શ
    python3 -m darshesh check નમસ્તે.દર્શ
    python3 -m darshesh check --full નમસ્તે.દર્શ   (આખું ફરી વાંચો)
"""
from __future__ import annotations

import sys

from .engine import Engine, format_issues
from .interpreter import DarsheshRuntimeError, Interpreter

USAGE = """દર્શેશ 0.1.0 — ગુજરાતી પ્રોગ્રામિંગ ભાષા

વપરાશ:
  python3 -m darshesh run   <ફાઇલ.દર્શ>   ફાઇલ ચલાવો
  python3 -m darshesh check <ફાઇલ.દર્શ>   ફક્ત ભૂલો ચકાસો
  python3 -m darshesh check --full <ફાઇલ.દર્શ>   આખું ફરી વાંચો
"""


def _read(path: str) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def main(argv=None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)

    if not args or args[0] in ("-h", "--help", "મદદ"):
        print(USAGE)
        return 0

    cmd, rest = args[0], args[1:]
    full = "--full" in rest
    rest = [a for a in rest if a != "--full"]

    if cmd not in ("run", "check") or not rest:
        print(USAGE)
        return 2

    path = rest[0]
    try:
        source = _read(path)
    except UnicodeDecodeError:
        print(f"આ ફાઇલ UTF-8 માં નથી: {path}")
        print("ફાઇલને UTF-8 માં સાચવો, પછી ફરી પ્રયત્ન કરો.")
        return 2
    except OSError as e:
        print(f"ફાઇલ વાંચી ન શકાઈ: {path} ({e.strerror})")
        return 2

    engine = Engine()
    try:
        result = engine.check(source, full=full)
    except RecursionError:
        print("આ ફાઇલ ઘણી ઊંડી છે — ચકાસતા પહેલા લીટીઓ નાની કરો.")
        return 2

    if not result.ok:
        print(format_issues(source, result.errors))
        print(f"\n{len(result.errors)} ભૂલ મળી. પહેલા આ સુધારો.")
        return 1

    if cmd == "check":
        print(f"બધું બરાબર છે. {len(result.re_read)} લીટી વંચાઈ, "
              f"{result.reused} લીટી કેશમાંથી આવી.")
        return 0

    interp = Interpreter()
    try:
        interp.run(result.statements)
    except RecursionError:
        print("પ્રોગ્રામ ઘણું ઊંડું ગયું — અટકાવ્યો.")
        return 1
    except DarsheshRuntimeError as e:
        print(format_issues(source, [e.as_issue()]))
        print(f"\n1 ભૂલ ચાલતી વખતે મળી (લીટી {e.line}).")
        return 1

    for line in interp.lines:
        print(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
