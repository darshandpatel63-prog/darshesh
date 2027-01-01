"""playground/src/*.js ને એક ફાઇલ darshesh-core.js માં જોડે છે.

    python3 playground/build.py

ક્રમ મહત્વનો છે: લેક્સર → પાર્સર → એન્જિન → કમ્પાઇલર → VM → API.
"""
from __future__ import annotations

import os

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = ["lexer.js", "parser.js", "engine.js", "compiler.js", "vm.js", "api.js"]


def main() -> int:
    parts = []
    for name in ORDER:
        path = os.path.join(HERE, "src", name)
        with open(path, "r", encoding="utf-8") as f:
            parts.append(f.read().rstrip() + "\n")
    out = os.path.join(HERE, "darshesh-core.js")
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(parts))
    size = os.path.getsize(out)
    print(f"darshesh-core.js લખાઈ — {size} bytes ({len(ORDER)} ફાઇલ)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
