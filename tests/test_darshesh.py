"""દર્શેશ સ્ટેજ 1 ની ચકાસણી (tests).  ચલાવો: python3 -m unittest discover -s tests"""
import unittest

from darshesh.compiler import compile_program
from darshesh.engine import Engine, format_issues
from darshesh.errors import DarsheshRuntimeError
from darshesh.lexer import lex_line
from darshesh.vm import VM


def run(src: str):
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        raise AssertionError(format_issues(src, res.errors))
    vm = VM()
    vm.run(compile_program(res.statements))
    return vm.lines


class TestLexer(unittest.TestCase):
    def test_tokens(self):
        toks, errs = lex_line('માનો x = "નમસ્તે"', 1)
        self.assertEqual(errs, [])
        self.assertEqual([t.kind for t in toks], ["KW", "NAME", "OP", "STRING"])
        self.assertEqual(toks[3].value, "નમસ્તે")

    def test_comment_is_ignored(self):
        toks, errs = lex_line('લખો("અ") # ટિપ્પણી', 1)
        self.assertEqual(errs, [])
        self.assertEqual(toks[-1].kind, "OP")

    def test_gujarati_digits(self):
        toks, errs = lex_line("૪૨", 1)
        self.assertEqual(errs, [])
        self.assertEqual(toks[0].value, 42)

    def test_unclosed_string(self):
        _, errs = lex_line('લખો("નમસ્તે', 1)
        self.assertEqual(len(errs), 1)
        self.assertIn("બંધ", errs[0].message)


class TestRun(unittest.TestCase):
    def test_hello(self):
        self.assertEqual(run('લખો("નમસ્તે દુનિયા")'), ["નમસ્તે દુનિયા"])

    def test_if_else(self):
        src = ('માનો નામ = "દર્શન"\n'
               'જો નામ == "દર્શન" તો {\n'
               '    લખો("નમસ્તે, " + નામ)\n'
               '} નહીંતર {\n'
               '    લખો("તમે કોણ?")\n'
               '}')
        self.assertEqual(run(src), ["નમસ્તે, દર્શન"])

    def test_function_and_loop(self):
        src = ('કામ સરવાળો(અ, બ) {\n'
               '    પાછું અ + બ\n'
               '}\n'
               'દરેક આંક માટે [1, 2, 3] {\n'
               '    લખો(સરવાળો(આંક, 10))\n'
               '}')
        self.assertEqual(run(src), ["11", "12", "13"])

    def test_while(self):
        src = ('માનો ગ = 0\n'
               'જ્યાં સુધી ગ < 3 {\n'
               '    લખો(ગ)\n'
               '    માનો ગ = ગ + 1\n'
               '}')
        self.assertEqual(run(src), ["0", "1", "2"])

    def test_division_by_zero(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run("લખો(1 / 0)")
        self.assertIn("શૂન્ય", cm.exception.message)

    def test_string_plus_number_is_a_clear_error(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run('લખો("અ" + 1)')
        self.assertIn("શબ્દ", cm.exception.message)


class TestErrorEngine(unittest.TestCase):
    def test_all_errors_in_one_pass(self):
        src = ('માનો અ = 5\n'
               'લખો(અ + બ)\n'
               'લખો(ગ)\n')
        res = Engine().check(src)
        self.assertFalse(res.ok)
        self.assertEqual(len(res.errors), 2)
        self.assertEqual([e.line for e in res.errors], [2, 3])

    def test_broken_line_does_not_cascade(self):
        src = ('લખો("નમસ્તે"\n'
               'લખો("બીજું")\n')
        res = Engine().check(src)
        self.assertEqual(len(res.errors), 1)

    def test_suggestion(self):
        src = 'માનો નામ = "દર્શન"\nલખો(નામ)\nલખો(નામ્)\n'
        res = Engine().check(src)
        self.assertTrue(res.errors)
        self.assertIn("નામ", res.errors[0].message)

    def test_incremental_re_read(self):
        eng = Engine()
        src = 'માનો અ = 1\nલખો(અ)\nલખો("પૂરું")\n'
        first = eng.check(src)
        self.assertEqual(first.re_read, [1, 2, 3, 4])   # લીટી 4 = છેલ્લી ખાલી લીટી
        self.assertEqual(first.reused, 0)

        same = eng.check(src)                      # કંઈ બદલાયું નથી
        self.assertEqual(same.re_read, [])
        self.assertEqual(same.reused, 4)

        edited = src.replace("લખો(અ)", "લખો(અ + 2)")   # ફક્ત લીટી 2 બદલાઈ
        after = eng.check(edited)
        self.assertEqual(after.re_read, [2])
        self.assertEqual(after.reused, 3)
        self.assertTrue(after.ok)

    def test_full_reread_ignores_cache(self):
        eng = Engine()
        src = "લખો(1)\n"
        eng.check(src)
        again = eng.check(src, full=True)
        self.assertEqual(again.re_read, [1, 2])

    def test_error_message_shape(self):
        src = 'માનો અ = 5\nલખો(અ + બ)\n'
        res = Engine().check(src)
        text = format_issues(src, res.errors)
        self.assertIn("ભૂલ 1/1", text)
        self.assertIn("લીટી 2", text)
        self.assertIn("2 | લખો(અ + બ)", text)


if __name__ == "__main__":
    unittest.main()


class TestHardening(unittest.TestCase):
    """સુરક્ષા સમીક્ષામાં મળેલા કિસ્સા — દરેકે સાફ ગુજરાતી ભૂલ આપવી જોઈએ, Python crash નહીં."""

    def test_deep_nesting_is_a_clean_error(self):
        src = "લખો(" + "(" * 500 + "1" + ")" * 500 + ")\n"
        res = Engine().check(src)
        self.assertFalse(res.ok)
        self.assertIn("ઊંડા", res.errors[0].message)

    def test_huge_number_is_a_clean_error(self):
        src = "લખો(" + "9" * 5000 + ")\n"
        res = Engine().check(src)
        self.assertFalse(res.ok)
        self.assertIn("મોટી", res.errors[0].message)

    def test_deep_recursion_stops(self):
        src = "કામ ફ(અ) {\n    પાછું ફ(અ + 1)\n}\nલખો(ફ(1))\n"
        res = Engine().check(src)
        self.assertTrue(res.ok)
        with self.assertRaises(DarsheshRuntimeError) as cm:
            VM().run(compile_program(res.statements))
        self.assertIn("ઊંડું", cm.exception.message)

    def test_infinite_loop_stops(self):
        src = "જ્યાં સુધી સાચું {\n}\n"
        res = Engine().check(src)
        self.assertTrue(res.ok)
        vm = VM()
        vm.MAX_STEPS = 5000
        with self.assertRaises(DarsheshRuntimeError) as cm:
            vm.run(compile_program(res.statements))
        self.assertIn("અટકાવ્યો", cm.exception.message)

    def test_print_sentinel_is_not_a_plain_string(self):
        src = 'માનો લખો = "BUILTIN_PRINT"\nલખો("અ")\n'
        res = Engine().check(src)
        self.assertTrue(res.ok)
        with self.assertRaises(DarsheshRuntimeError):
            VM().run(compile_program(res.statements))


# ---------------------------------------------------------------------------
# તબક્કો 2 — બાઇટકોડ VM
# ---------------------------------------------------------------------------

def run_vm(src: str):
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        raise AssertionError(format_issues(src, res.errors))
    vm = VM()
    vm.run(compile_program(res.statements))
    return vm.lines


PARITY_PROGRAMS = [
    'લખો("નમસ્તે દુનિયા")',
    'માનો અ = 2\nમાનો બ = 3\nલખો(અ + બ)\nલખો(અ * બ)\nલખો(બ / અ)',
    'જો 1 < 2 તો {\n    લખો("સાચું")\n} નહીંતર {\n    લખો("ખોટું")\n}',
    'માનો ગ = 0\nજ્યાં સુધી ગ < 3 {\n    લખો(ગ)\n    માનો ગ = ગ + 1\n}',
    'કામ બમણું(અ) {\n    પાછું અ * 2\n}\nલખો(બમણું(21))',
    'દરેક વ માટે [1, 2, 3] {\n    લખો(વ)\n}',
    'લખો([1, 2, 3])\nલખો({નામ: "દર્શન", ઉંમર: 20})',
    'લખો(સાચું અને ખોટું)\nલખો(સાચું અથવા ખોટું)\nલખો(નહીં સાચું)',
]


class TestVM(unittest.TestCase):
    def test_hello(self):
        self.assertEqual(run_vm('લખો("નમસ્તે દુનિયા")'), ["નમસ્તે દુનિયા"])

    def test_function_and_loop(self):
        src = ('કામ સરવાળો(અ, બ) {\n    પાછું અ + બ\n}\n'
               'દરેક આંક માટે [1, 2, 3] {\n    લખો(સરવાળો(આંક, 10))\n}\n')
        self.assertEqual(run_vm(src), ["11", "12", "13"])

    def test_programs_still_run(self):
        for src in PARITY_PROGRAMS:
            with self.subTest(src=src[:30]):
                self.assertEqual(run_vm(src), run(src))

    def test_short_circuit_and(self):
        self.assertEqual(run_vm("લખો(ખોટું અને 1 / 0)"), ["ખોટું"])

    def test_short_circuit_or(self):
        self.assertEqual(run_vm("લખો(સાચું અથવા 1 / 0)"), ["સાચું"])

    def test_division_by_zero_is_a_clean_error(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_vm("લખો(1 / 0)")
        self.assertIn("શૂન્ય", cm.exception.message)

    def test_recursion_stops(self):
        src = "કામ ફ(અ) {\n    પાછું ફ(અ + 1)\n}\nલખો(ફ(1))\n"
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_vm(src)
        self.assertIn("ઊંડું", cm.exception.message)

    def test_infinite_loop_stops(self):
        vm = VM()
        vm.MAX_STEPS = 5000
        eng = Engine()
        res = eng.check("જ્યાં સુધી સાચું {\n}\n")
        with self.assertRaises(DarsheshRuntimeError):
            vm.run(compile_program(res.statements))

    def test_wrong_argument_count(self):
        src = 'કામ ફ(અ) {\n    પાછું અ\n}\nલખો(ફ(1, 2))\n'
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_vm(src)
        self.assertIn("દલીલ", cm.exception.message)

    def test_nested_calls_and_closure(self):
        src = ('કામ જોડ(અ) {\n    પાછું અ + 1\n}\n'
               'કામ ફ(અ) {\n    પાછું જોડ(જોડ(અ))\n}\n'
               'લખો(ફ(1))\n')
        self.assertEqual(run_vm(src), ["3"])


class TestLongExpressions(unittest.TestCase):
    """ખૂબ લાંબી સાંકળ (1+1+1+...) પર સાફ ભૂલ — Python RecursionError નહીં."""

    def test_long_chain_is_a_clean_error(self):
        src = "લખો(" + "1+" * 400 + "1)\n"
        res = Engine().check(src)
        self.assertFalse(res.ok)
        self.assertIn("લાંબી", res.errors[0].message)


# ---------------------------------------------------------------------------
# તબક્કો 4 — વર્ગ (class) અને લાઇબ્રેરી
# ---------------------------------------------------------------------------

class TestClasses(unittest.TestCase):
    def test_class_with_constructor_and_method(self):
        src = ('વર્ગ બિંદુ {\n'
               '    કામ બનાવો(x, y) {\n'
               '        સ્વ.x = x\n'
               '        સ્વ.y = y\n'
               '    }\n'
               '    કામ અંતર() {\n'
               '        પાછું સ્વ.x * સ્વ.x + સ્વ.y * સ્વ.y\n'
               '    }\n'
               '}\n'
               'માનો બ = નવો બિંદુ(3, 4)\n'
               'લખો(બ.x)\n'
               'લખો(બ.અંતર())\n')
        self.assertEqual(run(src), ["3", "25"])

    def test_two_instances_are_independent(self):
        src = ('વર્ગ ડબ્બો {\n'
               '    કામ બનાવો(v) {\n'
               '        સ્વ.v = v\n'
               '    }\n'
               '    કામ વધારો() {\n'
               '        માનો જૂનું = સ્વ.v\n'
               '        સ્વ.v = જૂનું + 1\n'
               '        પાછું સ્વ.v\n'
               '    }\n'
               '}\n'
               'માનો અ = નવો ડબ્બો(10)\n'
               'માનો બ = નવો ડબ્બો(100)\n'
               'લખો(અ.વધારો())\n'
               'લખો(બ.વધારો())\n'
               'લખો(અ.v)\n')
        self.assertEqual(run(src), ["11", "101", "11"])

    def test_method_calls_another_method(self):
        src = ('વર્ગ ગણક {\n'
               '    કામ બમણું(x) {\n'
               '        પાછું x * 2\n'
               '    }\n'
               '    કામ ચાર(x) {\n'
               '        પાછું સ્વ.બમણું(સ્વ.બમણું(x))\n'
               '    }\n'
               '}\n'
               'લખો((નવો ગણક()).ચાર(3))\n')
        self.assertEqual(run(src), ["12"])

    def test_unknown_member_is_a_clean_error(self):
        src = ('વર્ગ ડબ્બો {\n'
               '    કામ બનાવો() {\n'
               '        સ્વ.v = 1\n'
               '    }\n'
               '}\n'
               'માનો ડ = નવો ડબ્બો()\n'
               'લખો(ડ.નામ)\n')
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run(src)
        self.assertIn("નથી", cm.exception.message)

    def test_new_unknown_class_is_a_name_error(self):
        res = Engine().check("માનો x = નવો નકલી()\n")
        self.assertFalse(res.ok)
        self.assertIn("વર્ગ", res.errors[0].message)

    def test_assignment_to_plain_name_is_rejected(self):
        res = Engine().check("માનો x = 1\nx = 2\n")
        self.assertFalse(res.ok)

    def test_class_body_only_takes_methods(self):
        res = Engine().check("વર્ગ અ {\n    માનો x = 1\n}\n")
        self.assertFalse(res.ok)
        self.assertIn("કામ", res.errors[0].message)


class TestLibrary(unittest.TestCase):
    def test_list_helpers(self):
        src = ('માનો ય = [1, 2, 3]\n'
               'લખો(લંબાઈ(ય))\n'
               'ઉમેરો(ય, 4)\n'
               'લખો(લંબાઈ(ય))\n'
               'લખો(કાઢો(ય, 2))\n'
               'લખો(ય)\n')
        self.assertEqual(run(src), ["3", "4", "3", "[1, 2, 3, 4]"])

    def test_map_keys_and_string(self):
        src = ('માનો ક = {નામ: "દર્શન", ઉંમર: 20}\n'
               'લખો(લંબાઈ(ક))\n'
               'લખો(કી(ક))\n'
               'લખો(શબ્દ(42) + "!")\n')
        self.assertEqual(run(src), ["2", "[નામ, ઉંમર]", "42!"])

    def test_out_of_range_is_a_clean_error(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run("લખો(કાઢો([1, 2], 5))")
        self.assertIn("ક્રમાંક", cm.exception.message)

    def test_length_of_number_is_a_clean_error(self):
        with self.assertRaises(DarsheshRuntimeError):
            run("લખો(લંબાઈ(5))")


# ---------------------------------------------------------------------------
# તબક્કો 5 — ચિત્ર (2D)
# ---------------------------------------------------------------------------

from darshesh.draw import to_svg  # noqa: E402


def run_shapes(src: str):
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        raise AssertionError(format_issues(src, res.errors))
    vm = VM()
    vm.run(compile_program(res.statements))
    return vm.shapes


class TestDrawing(unittest.TestCase):
    def test_shapes_are_recorded(self):
        src = ('માનો ચ = ચિત્રફલક(400, 300)\n'
               'ચ.ભરો("સફેદ")\n'
               'ચ.લંબચોરસ(10, 20, 30, 40, "લાલ")\n'
               'ચ.વર્તુળ(100, 100, 25, "વાદળી")\n'
               'ચ.રેખા(0, 0, 10, 10, "કાળો")\n'
               'ચ.લખાણ(5, 50, "નમસ્તે", "લીલો", 20)\n'
               'ચ.દેખાડો()\n')
        shapes = run_shapes(src)
        self.assertEqual(len(shapes), 5)
        self.assertEqual(shapes[0]["કિસ્મ"], "bg")
        self.assertEqual(shapes[1]["કિસ્મ"], "rect")
        self.assertEqual(shapes[1]["રંગ"], "#e53935")
        self.assertEqual(shapes[2]["r"], 25)
        self.assertEqual(shapes[3]["કિસ્મ"], "line")
        self.assertEqual(shapes[4]["માપ"], 20)

    def test_default_text_size(self):
        shapes = run_shapes('માનો ચ = ચિત્રફલક(100, 100)\nચ.લખાણ(1, 2, "અ", "કાળો")\n')
        self.assertEqual(shapes[0]["માપ"], 16)

    def test_unknown_colour_is_a_clean_error(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_shapes('માનો ચ = ચિત્રફલક(100, 100)\nચ.વર્તુળ(1, 2, 3, "ગુલાબીની")\n')
        self.assertIn("રંગ", cm.exception.message)

    def test_hex_colour_is_accepted(self):
        shapes = run_shapes('માનો ચ = ચિત્રફલક(10, 10)\nચ.વર્તુળ(1, 1, 1, "#123456")\n')
        self.assertEqual(shapes[0]["રંગ"], "#123456")

    def test_wrong_argument_count(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_shapes('માનો ચ = ચિત્રફલક(10, 10)\nચ.લંબચોરસ(1, 2, 3)\n')
        self.assertIn("દલીલ", cm.exception.message)

    def test_bad_canvas_size(self):
        with self.assertRaises(DarsheshRuntimeError):
            run_shapes('માનો ચ = ચિત્રફલક(0, 100)\n')

    def test_unknown_canvas_method(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_shapes('માનો ચ = ચિત્રફલક(10, 10)\nચ.કંઈનહીં()\n')
        self.assertIn("કામ નથી", cm.exception.message)

    def test_clear_empties_the_shapes(self):
        shapes = run_shapes('માનો ચ = ચિત્રફલક(10, 10)\n'
                            'ચ.લંબચોરસ(1, 2, 3, 4, "લાલ")\nચ.સાફકરો()\n')
        self.assertEqual(shapes, [])

    def test_svg_output(self):
        shapes = run_shapes('માનો ચ = ચિત્રફલક(100, 80)\n'
                            'ચ.વર્તુળ(10, 10, 5, "લાલ")\n'
                            'ચ.લખાણ(1, 20, "અ<બ", "કાળો")\n')
        svg = to_svg(shapes, 100, 80)
        self.assertIn('<svg', svg)
        self.assertIn('<circle cx="10" cy="10" r="5"', svg)
        self.assertIn("અ&lt;બ", svg)      # escaping


# ---------------------------------------------------------------------------
# તબક્કો 6 — ધ્વનિ
# ---------------------------------------------------------------------------

from darshesh.sound import to_wav  # noqa: E402


def run_sounds(src: str):
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        raise AssertionError(format_issues(src, res.errors))
    vm = VM()
    vm.run(compile_program(res.statements))
    return vm.sounds


class TestSound(unittest.TestCase):
    def test_notes_are_recorded(self):
        sounds = run_sounds('માનો ધ = ધ્વનિફલક()\n'
                            'ધ.સૂર("સા", 0.4)\n'
                            'ધ.મૌન(0.2)\n'
                            'ધ.સૂર(440, 0.5, 0.8)\n'
                            'ધ.વગાડો()\n')
        self.assertEqual(len(sounds), 3)
        self.assertEqual(sounds[0]["હર્ટ્ઝ"], 261.63)
        self.assertEqual(sounds[1]["કિસ્મ"], "rest")
        self.assertEqual(sounds[2]["હર્ટ્ઝ"], 440.0)
        self.assertEqual(sounds[2]["કદ"], 0.8)

    def test_default_volume(self):
        sounds = run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર("સા", 0.1)\n')
        self.assertEqual(sounds[0]["કદ"], 0.6)

    def test_bad_pitch_is_a_clean_error(self):
        with self.assertRaises(DarsheshRuntimeError):
            run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર("ક", 1)\n')

    def test_pitch_range(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર(99999, 1)\n')
        self.assertIn("Hz", cm.exception.message)

    def test_duration_limit(self):
        with self.assertRaises(DarsheshRuntimeError):
            run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર("સા", 99)\n')

    def test_total_limit(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર("સા", 9)\n' * 1 +
                       'ધ.સૂર("સા", 9)\nધ.સૂર("સા", 9)\nધ.સૂર("સા", 9)\n'
                       'ધ.સૂર("સા", 9)\nધ.સૂર("સા", 9)\nધ.સૂર("સા", 9)\nધ.સૂર("સા", 9)\n')
        self.assertIn("સેકન્ડ", cm.exception.message)

    def test_unknown_method(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_sounds('માનો ધ = ધ્વનિફલક()\nધ.કંઈનહીં()\n')
        self.assertIn("કામ નથી", cm.exception.message)

    def test_wav_bytes(self):
        sounds = run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર("સા", 0.2)\nધ.મૌન(0.1)\n')
        data = to_wav(sounds)
        self.assertTrue(data.startswith(b"RIFF"))
        self.assertGreater(len(data), 1000)

    def test_clear(self):
        sounds = run_sounds('માનો ધ = ધ્વનિફલક()\nધ.સૂર("સા", 0.1)\nધ.સાફકરો()\n')
        self.assertEqual(sounds, [])


from darshesh.web import MAX_BLOCKS, to_html  # noqa: E402


def run_page(src: str):
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        raise AssertionError(format_issues(src, res.errors))
    vm = VM()
    vm.run(compile_program(res.statements))
    return vm.page


class TestPage(unittest.TestCase):
    def test_blocks_are_recorded(self):
        page = run_page('માનો પ = પાનું("મારું પાનું")\n'
                        'પ.શીર્ષક("નમસ્તે")\n'
                        'પ.લખાણ("આ પાનું છે.")\n'
                        'પ.યાદી(["એક", "બે", 3])\n'
                        'પ.કોષ્ટક([["નામ", "ઉંમર"], ["દર્શન", 20]])\n'
                        'પ.બટન("વધુ જાણો", "https://example.com")\n'
                        'પ.દેખાડો()\n')
        self.assertEqual(page["શીર્ષક"], "મારું પાનું")
        self.assertEqual([b["કિસ્મ"] for b in page["બ્લોક"]],
                         ["h2", "p", "list", "table", "link"])
        self.assertEqual(page["બ્લોક"][2]["વસ્તુ"], ["એક", "બે", "3"])
        self.assertEqual(page["બ્લોક"][4]["લિંક"], "https://example.com")

    def test_no_page_means_none(self):
        self.assertIsNone(run_page('લખો("અ")\n'))

    def test_html_has_the_blocks(self):
        page = run_page('માનો પ = પાનું("મારું પાનું")\n'
                        'પ.શીર્ષક("નમસ્તે")\nપ.લખાણ("એક")\nપ.યાદી(["અ", "બ"])\n'
                        'પ.કોષ્ટક([["નામ"], ["દર્શન"]])\n'
                        'પ.બટન("દબાવો", "https://example.com")\n')
        html = to_html(page)
        self.assertTrue(html.startswith("<!doctype html>"))
        self.assertIn("<title>મારું પાનું</title>", html)
        self.assertIn("<h1>મારું પાનું</h1>", html)
        self.assertIn("<h2>નમસ્તે</h2>", html)
        self.assertIn("<p>એક</p>", html)
        self.assertIn("<li>અ</li>", html)
        self.assertIn("<th>નામ</th>", html)
        self.assertIn("<td>દર્શન</td>", html)
        self.assertIn('<a class="button" href="https://example.com">દબાવો</a>', html)

    def test_text_is_escaped(self):
        page = run_page('માનો પ = પાનું("<બંને> & \\"ભાવ\\"")\n'
                        'પ.લખાણ("1 < 2 અને \'એક\' > 0")\n'
                        'પ.બટન("<દબાવો>", "https://a.b/?x=1&y=2")\n')
        html = to_html(page)
        self.assertIn("&lt;બંને&gt; &amp; &quot;ભાવ&quot;", html)
        self.assertIn("1 &lt; 2 અને &#39;એક&#39; &gt; 0", html)
        self.assertIn('href="https://a.b/?x=1&amp;y=2"', html)
        self.assertNotIn("<બંને>", html)

    def test_javascript_link_is_refused(self):
        for bad in ('"javascript:alert(1)"', '"data:text/html,x"', '"//evil.example/x"',
                    '"એવું"'):
            with self.assertRaises(DarsheshRuntimeError) as cm:
                run_page('માનો પ = પાનું("અ")\nપ.બટન("દબાવો", ' + bad + ')\n')
            self.assertIn("લિંક", cm.exception.message)

    def test_backslash_or_newline_in_a_link_is_refused(self):
        # બ્રાઉઝર \ ને / ગણે છે — "/\evil.example" એ "//evil.example" બની જાય
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_page('માનો પ = પાનું("અ")\nપ.બટન("દબાવો", "/\\\\evil.example")\n')
        self.assertIn("લિંક", cm.exception.message)
        with self.assertRaises(DarsheshRuntimeError):
            run_page('માનો પ = પાનું("અ")\nપ.બટન("દબાવો", "https://a.b/\\nmore")\n')
        with self.assertRaises(DarsheshRuntimeError):
            run_page('માનો પ = પાનું("અ")\nપ.બટન("દબાવો", "https://a.b/\\tmore")\n')

    def test_safe_links_are_allowed(self):
        page = run_page('માનો પ = પાનું("લિંક")\n'
                        'પ.બટન("ઘર", "/")\nપ.બટન("ઉપર", "#ઉપર")\n'
                        'પ.બટન("મેલ", "mailto:a@b.c")\n'
                        'પ.બટન("બહાર", "http://example.com")\n')
        links = [b["લિંક"] for b in page["બ્લોક"]]
        self.assertEqual(links, ["/", "#ઉપર", "mailto:a@b.c", "http://example.com"])

    def test_clear(self):
        page = run_page('માનો પ = પાનું("સાફ")\nપ.લખાણ("એક")\nપ.સાફકરો()\n')
        self.assertEqual(page["બ્લોક"], [])

    def test_too_many_blocks(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_page('માનો પ = પાનું("લાંબું")\nમાનો અ = 0\n'
                     'જ્યાં સુધી અ < ' + str(MAX_BLOCKS + 5) + ' {\n'
                     '    પ.લખાણ("એક")\n    માનો અ = અ + 1\n}\n')
        self.assertIn("ભાગ", cm.exception.message)

    def test_bad_table_and_list(self):
        with self.assertRaises(DarsheshRuntimeError):
            run_page('માનો પ = પાનું("અ")\nપ.કોષ્ટક(["એક", "બે"])\n')
        with self.assertRaises(DarsheshRuntimeError):
            run_page('માનો પ = પાનું("અ")\nપ.કોષ્ટક([])\n')
        with self.assertRaises(DarsheshRuntimeError):
            run_page('માનો પ = પાનું("અ")\nપ.યાદી("એક")\n')

    def test_unknown_method(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_page('માનો પ = પાનું("અ")\nપ.કંઈનથી()\n')
        self.assertIn("કામ નથી", cm.exception.message)

    def test_method_without_parens(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_page('માનો પ = પાનું("અ")\nપ.લખાણ\n')
        self.assertIn("કૌંસ", cm.exception.message)

    def test_wrong_argument_count(self):
        with self.assertRaises(DarsheshRuntimeError) as cm:
            run_page('માનો પ = પાનું("અ")\nપ.બટન("દબાવો")\n')
        self.assertIn("દલીલ", cm.exception.message)

    def test_length_of_a_page_is_a_clean_error(self):
        with self.assertRaises(DarsheshRuntimeError):
            run('માનો પ = પાનું("અ")\nલખો(લંબાઈ(પ))\n')

    def test_printing_a_page_gives_a_name_not_an_address(self):
        self.assertEqual(run('લખો(પાનું("અ"))\n'), ["<પાનું>"])
        self.assertEqual(run('લખો(ધ્વનિફલક())\n'), ["<ધ્વનિફલક>"])
        self.assertEqual(run('લખો(ચિત્રફલક(10, 10))\n'), ["<ચિત્રફલક>"])

    def test_engine_knows_the_builtin(self):
        res = Engine().check('માનો પ = પાનું("અ")\nપ.લખાણ("એક")\n')
        self.assertTrue(res.ok)

    def test_cli_html_flag(self):
        import contextlib
        import io
        import os
        import tempfile

        from darshesh.cli import main

        src = 'માનો પ = પાનું("પાનું")\nપ.લખાણ("એક")\n'
        with tempfile.TemporaryDirectory() as tmp:
            prog = os.path.join(tmp, "પાનું.દર્શ")
            out = os.path.join(tmp, "પાનું.html")
            with open(prog, "w", encoding="utf-8") as f:
                f.write(src)
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                code = main(["run", "--html", out, prog])
            self.assertEqual(code, 0)
            with open(out, encoding="utf-8") as f:
                self.assertIn("<p>એક</p>", f.read())
            self.assertIn("પાનું સાચવ્યું", buf.getvalue())

    def test_cli_html_needs_a_name(self):
        import contextlib
        import io

        from darshesh.cli import main

        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = main(["run", "--html"])
        self.assertEqual(code, 2)
        self.assertIn("--html", buf.getvalue())
