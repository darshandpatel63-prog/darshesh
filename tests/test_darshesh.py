"""દર્શેશ સ્ટેજ 1 ની ચકાસણી (tests).  ચલાવો: python3 -m unittest discover -s tests"""
import unittest

from darshesh.engine import Engine, format_issues
from darshesh.interpreter import DarsheshRuntimeError, Interpreter
from darshesh.lexer import lex_line


def run(src: str):
    eng = Engine()
    res = eng.check(src)
    if not res.ok:
        raise AssertionError(format_issues(src, res.errors))
    interp = Interpreter()
    interp.run(res.statements)
    return interp.lines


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
            Interpreter().run(res.statements)
        self.assertIn("ઊંડું", cm.exception.message)

    def test_infinite_loop_stops(self):
        src = "જ્યાં સુધી સાચું {\n}\n"
        res = Engine().check(src)
        self.assertTrue(res.ok)
        interp = Interpreter()
        interp.MAX_STEPS = 5000
        with self.assertRaises(DarsheshRuntimeError) as cm:
            interp.run(res.statements)
        self.assertIn("અટકાવ્યો", cm.exception.message)

    def test_print_sentinel_is_not_a_plain_string(self):
        src = 'માનો લખો = "BUILTIN_PRINT"\nલખો("અ")\n'
        res = Engine().check(src)
        self.assertTrue(res.ok)
        with self.assertRaises(DarsheshRuntimeError):
            Interpreter().run(res.statements)


# ---------------------------------------------------------------------------
# તબક્કો 2 — બાઇટકોડ VM
# ---------------------------------------------------------------------------

from darshesh.compiler import compile_program
from darshesh.vm import VM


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

    def test_matches_the_tree_walker(self):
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
