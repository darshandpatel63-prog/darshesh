"""દર્શેશ સ્ટેજ 1 કમાન્ડ લાઇન.

    python3 -m darshesh run   નમસ્તે.દર્શ
    python3 -m darshesh check નમસ્તે.દર્શ
    python3 -m darshesh check --full નમસ્તે.દર્શ   (આખું ફરી વાંચો)
"""
from __future__ import annotations

import sys

from .compiler import compile_program
from .engine import Engine, format_issues
from .errors import DarsheshRuntimeError
from .vm import VM

USAGE = """દર્શેશ 0.2.0 — ગુજરાતી પ્રોગ્રામિંગ ભાષા

વપરાશ:
  python3 -m darshesh run   <ફાઇલ.દર્શ>   ફાઇલ ચલાવો (બાઇટકોડ VM)
  python3 -m darshesh check <ફાઇલ.દર્શ>   ફક્ત ભૂલો ચકાસો
  python3 -m darshesh check --full <ફાઇલ.દર્શ>   આખું ફરી વાંચો
  python3 -m darshesh dis   <ફાઇલ.દર્શ>   બાઇટકોડ છાપો
  python3 -m darshesh run --svg ચિત્ર.svg <ફાઇલ.દર્શ>   ચિત્ર SVG તરીકે સાચવો
  python3 -m darshesh run --wav ધ્વનિ.wav <ફાઇલ.દર્શ>   ધ્વનિ WAV તરીકે સાચવો
  python3 -m darshesh run --html પાનું.html <ફાઇલ.દર્શ>  વેબ પાનું HTML તરીકે સાચવો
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
    wav_path = None
    if "--wav" in rest:
        i = rest.index("--wav")
        if i + 1 >= len(rest):
            print("--wav પછી ફાઇલનું નામ આપો.")
            return 2
        wav_path = rest[i + 1]
        rest = rest[:i] + rest[i + 2:]

    html_path = None
    if "--html" in rest:
        i = rest.index("--html")
        if i + 1 >= len(rest):
            print("--html પછી ફાઇલનું નામ આપો.")
            return 2
        html_path = rest[i + 1]
        rest = rest[:i] + rest[i + 2:]

    svg_path = None
    if "--svg" in rest:
        i = rest.index("--svg")
        if i + 1 >= len(rest):
            print("--svg પછી ફાઇલનું નામ આપો.")
            return 2
        svg_path = rest[i + 1]
        rest = rest[:i] + rest[i + 2:]

    if cmd not in ("run", "check", "dis") or not rest:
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

    code = compile_program(result.statements)

    if cmd == "dis":
        for i, (op, arg, line) in enumerate(code.instrs):
            print(f"{i:4}  {op:<10} {'' if arg is None else arg!s:<6}  # લીટી {line}")
        print(f"\nસંખ્યાઓ/શબ્દો: {code.consts}")
        print(f"નામ: {code.names}")
        return 0

    runner = VM()
    try:
        runner.run(code)
    except RecursionError:
        print("પ્રોગ્રામ ઘણું ઊંડું ગયું — અટકાવ્યો.")
        return 1
    except DarsheshRuntimeError as e:
        print(format_issues(source, [e.as_issue()]))
        print(f"\n1 ભૂલ ચાલતી વખતે મળી (લીટી {e.line}).")
        return 1

    for line in runner.lines:
        print(line)

    if html_path and runner.page:
        from .web import to_html
        with open(html_path, "w", encoding="utf-8") as f:
            f.write(to_html(runner.page))
        print(f"પાનું સાચવ્યું: {html_path}")

    if wav_path and runner.sounds:
        from .sound import to_wav
        with open(wav_path, "wb") as f:
            f.write(to_wav(runner.sounds))
        print(f"ધ્વનિ સાચવ્યું: {wav_path}")

    if svg_path and runner.shapes:
        from .draw import to_svg
        w, h = runner.canvas_size or (400, 300)
        with open(svg_path, "w", encoding="utf-8") as f:
            f.write(to_svg(runner.shapes, w, h))
        print(f"ચિત્ર સાચવ્યું: {svg_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
