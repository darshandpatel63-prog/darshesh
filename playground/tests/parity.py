"""Python યંત્ર અને JS યંત્ર — એક જ પ્રોગ્રામ પર સરખું પરિણામ આપે છે?

    python3 playground/tests/parity.py

દરેક પ્રોગ્રામ Python (VM) થી અને Node (darshesh-core.js) થી ચલાવે છે,
પછી આઉટપુટ, ભૂલો અને runtime ભૂલ સરખાવે છે.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, ROOT)

from darshesh.compiler import compile_program          # noqa: E402
from darshesh.engine import Engine                     # noqa: E402
from darshesh.errors import DarsheshRuntimeError       # noqa: E402
from darshesh.vm import VM                             # noqa: E402
from darshesh.web import to_html                       # noqa: E402

CASES = {
    "hello": 'લખો("નમસ્તે દુનિયા")\n',
    "if_else": ('માનો નામ = "દર્શન"\nજો નામ == "દર્શન" તો {\n'
                '    લખો("નમસ્તે, " + નામ)\n} નહીંતર {\n    લખો("તમે કોણ?")\n}\n'),
    "func_loop": ('કામ સરવાળો(અ, બ) {\n    પાછું અ + બ\n}\n'
                  'દરેક આંક માટે [1, 2, 3] {\n    લખો(સરવાળો(આંક, 10))\n}\n'),
    "while": ('માનો ગ = 0\nજ્યાં સુધી ગ < 3 {\n    લખો(ગ)\n'
              '    માનો ગ = ગ + 1\n}\n'),
    "values": 'લખો(સાચું)\nલખો(ખોટું)\nલખો(શૂન્ય)\nલખો(4 / 2)\nલખો([1, 2])\n',
    "short_circuit": 'લખો(ખોટું અને 1 / 0)\nલખો(સાચું અથવા 1 / 0)\n',
    "two_errors": ('માનો અ = 5\nલખો(અ + બ)\nલખો(ગ)\n'),
    "syntax_error": ('લખો("નમસ્તે"\nલખો("બીજું")\n'),
    "div_zero": 'લખો(1 / 0)\n',
    "gujarati_digits": 'લખો(૪૨)\n',
    "unknown_name": 'લખો(નામ્)\n',
    "nested_loops": ('માનો અ = 0\nજ્યાં સુધી અ < 2 {\n    માનો બ = 0\n'
                     '    જ્યાં સુધી બ < 2 {\n        લખો(અ * 10 + બ)\n'
                     '        માનો બ = બ + 1\n    }\n    માનો અ = અ + 1\n}\n'),
    "map_and_list": 'માનો ક = {નામ: "દર્શન", ઉંમર: 20}\nલખો(ક)\nલખો(ક["નામ"])\n',
    "unary_minus": 'લખો(-5)\nલખો(-(2 + 3))\nલખો(નહીં સાચું)\n',
    "string_ops": 'લખો("અ" + "બ")\nલખો("અ" == "અ")\nલખો("અ" < "બ")\n',
    "escapes": 'લખો("એક\\nબે")\n',
    "func_list": 'કામ યાદી() {\n    પાછું [1, 2, 3]\n}\nલખો(યાદી())\n',
    "if_nested": ('માનો અ = 5\nજો અ > 3 તો {\n    જો અ < 10 તો {\n'
                  '        લખો("વચ્ચે")\n    }\n}\n'),
    "return_early": ('કામ ચકાસ(અ) {\n    જો અ < 0 તો {\n        પાછું "નકાર"\n    }\n'
                     '    પાછું "હકાર"\n}\nલખો(ચકાસ(-1))\nલખો(ચકાસ(1))\n'),
    "deep_nesting": 'લખો(' + '(' * 120 + '1' + ')' * 120 + ')\n',
    "huge_number": 'લખો(' + '9' * 70 + ')\n',
    "bad_char": 'લખો(1) @\n',
    "prototype_names": 'લખો(toString)\nલખો(constructor)\n',
    "long_chain": 'લખો(' + "1+" * 400 + '1)\n',
    "class_basic": (
        "વર્ગ બિંદુ {\n"
        "    કામ બનાવો(x, y) {\n        સ્વ.x = x\n        સ્વ.y = y\n    }\n"
        "    કામ અંતર() {\n        પાછું સ્વ.x * સ્વ.x + સ્વ.y * સ્વ.y\n    }\n"
        "}\nમાનો બ = નવો બિંદુ(3, 4)\nલખો(બ.x)\nલખો(બ.અંતર())\n"),
    "class_two_instances": (
        "વર્ગ ડબ્બો {\n    કામ બનાવો(v) {\n        સ્વ.v = v\n    }\n"
        "    કામ વધારો() {\n        સ્વ.v = સ્વ.v + 1\n        પાછું સ્વ.v\n    }\n}\n"
        "માનો અ = નવો ડબ્બો(10)\nમાનો બ = નવો ડબ્બો(100)\n"
        "લખો(અ.વધારો())\nલખો(બ.વધારો())\nલખો(અ.v)\n"),
    "library": ("માનો ય = [1, 2, 3]\nઉમેરો(ય, 4)\nલખો(લંબાઈ(ય))\nલખો(કાઢો(ય, 1))\n"
                "લખો(કી({અ: 1, બ: 2}))\nલખો(શબ્દ(7) + \"!\")\n"),
    "drawing": ("માનો ચ = ચિત્રફલક(400, 300)\nચ.ભરો(\"સફેદ\")\n"
                "ચ.લંબચોરસ(10, 10, 100, 50, \"લાલ\")\nચ.વર્તુળ(200, 150, 40, \"વાદળી\")\n"
                "ચ.રેખા(0, 0, 400, 300, \"કાળો\")\nચ.લખાણ(20, 40, \"નમસ્તે\", \"લીલો\", 20)\n"
                "ચ.દેખાડો()\n"),
    "drawing_bad_colour": "માનો ચ = ચિત્રફલક(100, 100)\nચ.વર્તુળ(1, 2, 3, \"ગુલાબીની\")\n",
    "drawing_clear": "માનો ચ = ચિત્રફલક(100, 100)\nચ.લંબચોરસ(1, 2, 3, 4, \"લાલ\")\nચ.સાફકરો()\nચ.વર્તુળ(5, 5, 5, \"લીલો\")\n",
    "sound": ("માનો ધ = ધ્વનિફલક()\nધ.સૂર(\"સા\", 0.4)\nધ.મૌન(0.2)\n"
              "ધ.સૂર(440, 0.5, 0.8)\nધ.વગાડો()\n"),
    "sound_bad_note": "માનો ધ = ધ્વનિફલક()\nધ.સૂર(\"ક\", 1)\n",
    "sound_too_long": "માનો ધ = ધ્વનિફલક()\nધ.સૌર(\"સા\", 99)\n",
    "page_basic": ('માનો પ = પાનું("મારું પાનું")\nપ.શીર્ષક("નમસ્તે")\n'
                   'પ.લખાણ("આ પાનું દર્શેશ થી બન્યું.")\nપ.યાદી(["એક", "બે", 3])\n'
                   'પ.કોષ્ટક([["નામ", "ઉંમર"], ["દર્શન", 20]])\n'
                   'પ.બટન("વધુ જાણો", "https://example.com")\nપ.દેખાડો()\n'),
    "page_escape": ('માનો પ = પાનું("<બંને> & \"ભાવ\"")\n'
                    'પ.લખાણ("1 < 2 અને \'એક\' > 0")\nપ.બટન("<દબાવો>", "https://a.b/?x=1&y=2")\n'),
    "page_table_one_row": 'માનો પ = પાનું("ટેબલ")\nપ.કોષ્ટક([["અ", "બ"]])\n',
    "page_links_ok": ('માનો પ = પાનું("લિંક")\nપ.બટન("ઘર", "/")\nપ.બટન("ઉપર", "#ઉપર")\n'
                      'પ.બટન("મેલ", "mailto:a@b.c")\n'),
    "page_bad_link": 'માનો પ = પાનું("ખરાબ")\nપ.બટન("દબાવો", "javascript:alert(1)")\n',
    "page_bad_link2": 'માનો પ = પાનું("ખરાબ")\nપ.બટન("દબાવો", "//evil.example/x")\n',
    "page_bad_table": 'માનો પ = પાનું("ખરાબ")\nપ.કોષ્ટક(["એક", "બે"])\n',
    "page_empty_table": 'માનો પ = પાનું("ખરાબ")\nપ.કોષ્ટક([])\n',
    "page_bad_list": 'માનો પ = પાનું("ખરાબ")\nપ.યાદી("એક")\n',
    "page_too_many_blocks": ('માનો પ = પાનું("લાંબું")\nમાનો અ = 0\n'
                             'જ્યાં સુધી અ < 250 {\n    પ.લખાણ("એક")\n'
                             '    માનો અ = અ + 1\n}\n'),
    "page_clear": ('માનો પ = પાનું("સાફ")\nપ.લખાણ("એક")\nપ.સાફકરો()\nપ.લખાણ("બે")\n'),
    "page_unknown_method": 'માનો પ = પાનું("અ")\nપ.કંઈનથી()\n',
    "page_long_text": ('માનો પ = પાનું("અ")\nમાનો શ = ""\nમાનો અ = 0\n'
                       'જ્યાં સુધી અ < 2100 {\n  માનો શ = શ + "અ"\n  માનો અ = અ + 1\n}\n'
                       'પ.લખાણ(શ)\n'),
    "page_xss": ('માનો પ = પાનું("<script>alert(1)</script>")\n'
                 'પ.લખાણ("<img src=x onerror=alert(1)>")\n'
                 'પ.બટન("x", "https://a.b/\\" onmouseover=\\"alert(1)")\n'),
    "page_proto_method": 'માનો પ = પાનું("અ")\nપ.constructor()\n',
    "page_link_backslash": ('માનો પ = પાનું("અ")\n'
                            'પ.બટન("દબાવો", "/\\\\evil.example")\n'),
    "page_link_newline": ('માનો પ = પાનું("અ")\n'
                          'પ.બટન("દબાવો", "https://a.b/\\nmore")\n'),
    "page_no_parens": 'માનો પ = પાનું("અ")\nપ.લખાણ\n',
    "page_length": 'માનો પ = પાનું("અ")\nલખો(લંબાઈ(પ))\n',
    "page_printed": 'લખો(પાનું("અ"))\nલખો(ધ્વનિફલક())\nલખો(ચિત્રફલક(10, 10))\n',
    "page_text_map": 'માનો પ = પાનું("અ")\nપ.લખાણ({અ: 1})\n',
    "page_wrong_argc": 'માનો પ = પાનું("અ")\nપ.બટન("દબાવો")\n',
    "class_bad_member": (
        "વર્ગ ડબ્બો {\n    કામ બનાવો() {\n        સ્વ.v = 1\n    }\n}\n"
        "માનો ડ = નવો ડબ્બો()\nલખો(ડ.નામ)\n"),
}


def py_result(src: str) -> dict:
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        return {"output": [], "errors": [{"line": e.line, "message": e.message} for e in res.errors],
                "runtimeError": None, "shapes": [], "sounds": [], "page": None}
    vm = VM()
    try:
        vm.run(compile_program(res.statements))
    except DarsheshRuntimeError as e:
        return {"output": vm.lines, "errors": [],
                "runtimeError": {"line": e.line, "message": e.message}, "shapes": vm.shapes,
                "sounds": vm.sounds,
                "page": to_html(vm.page) if vm.page else None}
    return {"output": vm.lines, "errors": [], "runtimeError": None, "shapes": vm.shapes,
            "sounds": vm.sounds,
            "page": to_html(vm.page) if vm.page else None}


def js_result(src: str) -> dict:
    with tempfile.NamedTemporaryFile("w", suffix=".દર્શ", delete=False, encoding="utf-8") as f:
        f.write(src)
        path = f.name
    try:
        p = subprocess.run(["node", os.path.join(HERE, "run_one.mjs"), path],
                           capture_output=True, text=True, timeout=60)
    finally:
        os.unlink(path)
    if p.returncode != 0:
        return {"error": p.stderr.strip()[:300]}
    return json.loads(p.stdout)


def main() -> int:
    core = os.path.join(HERE, "..", "darshesh-core.js")
    if not os.path.exists(core):
        print("darshesh-core.js હજુ નથી — પહેલા યંત્ર આવવું જોઈએ.")
        return 2

    bad = 0
    for name, src in CASES.items():
        a, b = py_result(src), js_result(src)
        if a == b:
            print(f"PASS  {name}")
        else:
            bad += 1
            print(f"FAIL  {name}\n  python: {a}\n  js    : {b}")
    print(f"\n{len(CASES) - bad}/{len(CASES)} સરખા")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
