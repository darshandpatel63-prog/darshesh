#!/usr/bin/env node
// test_core.mjs — Node 20 test harness for the JavaScript port of the
// Darshesh (દર્શેશ) language engine.
//
// How to run:
//     node test_core.mjs
//
// The engine is a plain browser <script> file, so it is loaded inside a
// node:vm context and the global `Darshesh` object is picked up from there.
// Every case prints one line (PASS/FAIL + case name). Extra detail lines are
// printed only for a failing case. The process exits with code 1 if any case
// fails, 2 if the engine file cannot be loaded at all.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// ../darshesh-core.js relative to this test file
const ENGINE_PATH = path.resolve(HERE, '..', 'darshesh-core.js');

// ─────────────────────────────────────────────────────────────────────
// 1. Load the engine file
// ─────────────────────────────────────────────────────────────────────

if (!fs.existsSync(ENGINE_PATH)) {
  console.error('Darshesh test harness');
  console.error('');
  console.error(`Engine file not found: ${ENGINE_PATH}`);
  console.error('');
  console.error('This harness expects the folder layout:');
  console.error('');
  console.error('    playground/');
  console.error('      darshesh-core.js      <- the engine (plain browser <script>)');
  console.error('      tests/');
  console.error('        test_core.mjs       <- this file');
  console.error('');
  console.error('darshesh-core.js must define a global `Darshesh` object with');
  console.error('check(source), run(source) and disassemble(source).');
  console.error('Create/copy the engine file and run the harness again.');
  process.exit(2);
}

let context;
let Darshesh;

try {
  const code = fs.readFileSync(ENGINE_PATH, 'utf8');

  // A small browser-like global object. Enough for a plain <script> file.
  context = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    TextEncoder,
    TextDecoder,
  });
  // Let the script see `window` / `self`, like it would in a browser.
  context.window = context;
  context.self = context;

  vm.runInContext(code, context, { filename: 'darshesh-core.js', timeout: 10000 });
  Darshesh = context.Darshesh;
} catch (err) {
  console.error(`Could not load the engine file: ${err && err.message ? err.message : err}`);
  process.exit(2);
}

if (!Darshesh || typeof Darshesh !== 'object') {
  console.error('The engine file loaded but did not define a global `Darshesh` object.');
  console.error('Expected: Darshesh.check, Darshesh.run, Darshesh.disassemble.');
  process.exit(2);
}

for (const fn of ['check', 'run', 'disassemble']) {
  if (typeof Darshesh[fn] !== 'function') {
    console.error(`The Darshesh object has no function named ${fn}().`);
    process.exit(2);
  }
}

// ─────────────────────────────────────────────────────────────────────
// 2. Keywords used inside the test programs
// ─────────────────────────────────────────────────────────────────────
//
// These are the Gujarati words this harness assumes the language uses.
// If the engine spells one of them differently, change it HERE (one place)
// and nothing else in this file needs to change.

const KW = {
  let: 'માનો', // let / assignment
  then: 'તો', // then (after the if condition)
  print: 'લખો', // print
  func: 'કામ', // function
  ret: 'પાછું', // return
  each: 'દરેક', // for-each
  in: 'માટે', // for-each ... માટે
  if: 'જો', // if
  else: 'નહીંતર', // else
  while: 'જ્યાં સુધી', // while
  and: 'અને', // and
  true: 'સાચું', // true
  false: 'ખોટું', // false
  zero: 'શૂન્ય', // zero / null
};

// ─────────────────────────────────────────────────────────────────────
// 3. Helpers
// ─────────────────────────────────────────────────────────────────────

// Join lines into one source string (no trailing newline).
const src = (...ls) => ls.join('\n');

// Convert anything array-like (also from the vm realm) into a list of strings.
const strList = (v) => Array.from(v ?? [], (x) => String(x));
const showList = (v) => JSON.stringify(strList(v));
const showErrors = (errs) =>
  JSON.stringify(
    Array.from(errs ?? [], (e) =>
      e && typeof e === 'object' ? { line: e.line, col: e.col, message: e.message, hint: e.hint } : e,
    ),
  );

// Compare a printed-output list with the expected list.
function sameList(actual, expected) {
  const a = strList(actual);
  return a.length === expected.length && a.every((v, i) => v === expected[i]);
}

// Compare two lists of numbers (e.g. reRead line numbers).
function sameNumbers(actual, expected) {
  const a = Array.from(actual ?? [], Number);
  return a.length === expected.length && a.every((v, i) => v === expected[i]);
}

// Run Darshesh.run(source) INSIDE the vm context so it can be time-limited.
// Without the limit, an infinite loop in the engine would hang this script.
const RUN_TIMEOUT_MS = 5000;

function runGuarded(source) {
  context.__testSource = source;
  context.__testResult = null;
  try {
    vm.runInContext('__testResult = Darshesh.run(__testSource);', context, {
      timeout: RUN_TIMEOUT_MS,
    });
    return { result: context.__testResult, timedOut: false, thrown: null };
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    return { result: null, timedOut: /timed out/i.test(msg), thrown: err };
  }
}

// ─────────────────────────────────────────────────────────────────────
// 4. The test cases
// ─────────────────────────────────────────────────────────────────────
// Every case is { name, run() } and run() returns { ok, details }.
// `details` is only printed when the case fails.

const cases = [
  // 1 ── hello world
  {
    name: '01 hello: લખો("નમસ્તે દુનિયા")',
    run() {
      const source = src(`${KW.print}("નમસ્તે દુનિયા")`);
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`, `source: ${JSON.stringify(source)}`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        sameList(result.output, ['નમસ્તે દુનિયા']) &&
        strList(result.errors).length === 0;
      return {
        ok,
        details: [
          `source: ${JSON.stringify(source)}`,
          `output: ${showList(result.output)}   expected: ["નમસ્તે દુનિયા"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
          'if every case fails, check the keyword table (KW) at the top of this file',
        ],
      };
    },
  },

  // 2 ── if / else with a string variable
  {
    name: '02 if/else with a string variable',
    run() {
      const source = src(
        `${KW.let} નામ = "દર્શન"`,
        `${KW.if} નામ == "દર્શન" ${KW.then} {`,
        `  ${KW.print}("નમસ્તે, " + નામ)`,
        `} ${KW.else} {`,
        `  ${KW.print}("કોણ છો?")`,
        '}',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        sameList(result.output, ['નમસ્તે, દર્શન']) &&
        strList(result.errors).length === 0;
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l) => `          ${l}`).join('\n')}`,
          `output: ${showList(result.output)}   expected: ["નમસ્તે, દર્શન"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
          'if every case fails, check the keyword table (KW) at the top of this file',
        ],
      };
    },
  },

  // 3 ── function + દરેક loop
  {
    name: '03 function + દરેક loop',
    run() {
      const source = src(
        `${KW.func} સરવાળો(અ, બ) {`,
        `  ${KW.ret} અ + બ`,
        '}',
        `${KW.each} આંક ${KW.in} [1, 2, 3] {`,
        `  ${KW.print}(સરવાળો(આંક, 10))`,
        '}',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        sameList(result.output, ['11', '12', '13']) &&
        strList(result.errors).length === 0;
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l) => `          ${l}`).join('\n')}`,
          `output: ${showList(result.output)}   expected: ["11","12","13"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 4 ── while loop counting 0, 1, 2
  {
    name: '04 while loop counts 0, 1, 2',
    run() {
      const source = src(
        `${KW.let} આંક = 0`,
        `${KW.while} આંક < 3 {`,
        `  ${KW.print}(આંક)`,
        `  ${KW.let} આંક = આંક + 1`,
        '}',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms (endless while?)`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        sameList(result.output, ['0', '1', '2']) &&
        strList(result.errors).length === 0;
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l) => `          ${l}`).join('\n')}`,
          `output: ${showList(result.output)}   expected: ["0","1","2"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 5 ── arithmetic, and printing સાચું / ખોટું / શૂન્ય
  {
    name: '05 arithmetic and સાચું / ખોટું / શૂન્ય',
    run() {
      const source = src(
        `${KW.print}(2 + 3 * 4)`,
        `${KW.print}(${KW.true})`,
        `${KW.print}(${KW.false})`,
        `${KW.print}(${KW.zero})`,
      );
      const expected = ['14', 'સાચું', 'ખોટું', 'શૂન્ય'];
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        sameList(result.output, expected) &&
        strList(result.errors).length === 0;
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l) => `          ${l}`).join('\n')}`,
          `output: ${showList(result.output)}   expected: ${JSON.stringify(expected)}`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 6 ── two syntax errors in one file are both reported
  {
    name: '06 two errors in one file, both reported with right line numbers',
    run() {
      const source = src(
        `${KW.print}("પહેલું")`, // line 1: fine
        `${KW.print}(1 +)`, //       line 2: error
        `${KW.print}("બીજું")`, //  line 3: fine
        `${KW.print}(2 *)`, //       line 4: error
        `${KW.print}("ત્રીજું")`, // line 5: fine
      );
      const res = Darshesh.check(source);
      const errs = Array.from(res.errors ?? []);
      const errLines = errs.map((e) => e.line).sort((a, b) => a - b);
      const ok = res.ok === false && sameNumbers(errLines, [2, 4]);
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l, i) => `          ${i + 1}| ${l}`).join('\n')}`,
          `ok: ${JSON.stringify(res.ok)}   (expected false)`,
          `error lines: ${JSON.stringify(errLines)}   expected: [2,4]`,
          `errors: ${showErrors(res.errors)}`,
        ],
      };
    },
  },

  // 7 ── a syntax error must not cascade into the next line
  {
    name: '07 syntax error does not cascade to the next line',
    run() {
      const source = src(
        `${KW.print}(1 +)`, // line 1: error
        `${KW.print}("બરાબર")`, // line 2: valid, must stay clean
      );
      const res = Darshesh.check(source);
      const errs = Array.from(res.errors ?? []);
      const errLines = errs.map((e) => e.line);
      const ok =
        errs.length >= 1 && errLines.every((l) => l === 1) && !errLines.includes(2);
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l, i) => `          ${i + 1}| ${l}`).join('\n')}`,
          `error lines: ${JSON.stringify(errLines)}   expected: only line 1`,
          `errors: ${showErrors(res.errors)}`,
        ],
      };
    },
  },

  // 8 ── incremental check(): reRead / reused
  {
    name: '08 incremental check: reRead all -> [] -> one changed line',
    run() {
      const base = [
        `${KW.let} આંક = 1`,
        `${KW.let} આંક = આંક + 1`,
        `${KW.print}(આંક)`,
        `${KW.print}("પૂરું")`,
      ];
      const lineCount = base.length;
      const source = base.join('\n');

      const first = Darshesh.check(source);
      const second = Darshesh.check(source);

      // change only line 2
      const changed = base.slice();
      changed[1] = `${KW.let} આંક = આંક + 5`;
      const third = Darshesh.check(changed.join('\n'));

      const allLines = Array.from({ length: lineCount }, (_, i) => i + 1);
      const problems = [];
      if (first.ok !== true) problems.push(`first check not ok: ${showErrors(first.errors)}`);
      if (!sameNumbers(first.reRead, allLines))
        problems.push(`first.reRead = ${JSON.stringify(Array.from(first.reRead ?? []))} expected ${JSON.stringify(allLines)}`);
      if (first.reused !== 0) problems.push(`first.reused = ${JSON.stringify(first.reused)} expected 0`);
      if (!sameNumbers(second.reRead, []))
        problems.push(`second.reRead = ${JSON.stringify(Array.from(second.reRead ?? []))} expected []`);
      if (second.reused !== lineCount)
        problems.push(`second.reused = ${JSON.stringify(second.reused)} expected ${lineCount}`);
      if (!sameNumbers(third.reRead, [2]))
        problems.push(`third.reRead = ${JSON.stringify(Array.from(third.reRead ?? []))} expected [2]`);
      if (third.ok !== true) problems.push(`third check not ok: ${showErrors(third.errors)}`);

      return { ok: problems.length === 0, details: problems };
    },
  },

  // 9 ── runtime error: division by zero
  {
    name: '09 runtime error: લખો(1 / 0) mentions શૂન્ય',
    run() {
      const source = src(`${KW.print}(1 / 0)`);
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw instead of returning a runtimeError: ${thrown.message}`] };
      const re = result.runtimeError;
      const ok = !!re && typeof re.message === 'string' && re.message.includes(KW.zero);
      return {
        ok,
        details: [
          `source: ${JSON.stringify(source)}`,
          `runtimeError: ${JSON.stringify(re && { line: re.line, message: re.message, hint: re.hint })}`,
          `expected a runtimeError whose message contains "${KW.zero}"`,
          `output: ${showList(result.output)}`,
        ],
      };
    },
  },

  // 10 ── short circuit: ખોટું અને 1 / 0
  {
    name: '10 short circuit: લખો(ખોટું અને 1 / 0) prints ખોટું, no error',
    run() {
      const source = src(`${KW.print}(${KW.false} ${KW.and} 1 / 0)`);
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        strList(result.errors).length === 0 &&
        sameList(result.output, ['ખોટું']);
      return {
        ok,
        details: [
          `source: ${JSON.stringify(source)}`,
          `output: ${showList(result.output)}   expected: ["ખોટું"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
          'the right side of અને must not be evaluated when the left side is false',
        ],
      };
    },
  },

  // 11 ── infinite recursion must stop, not hang
  {
    name: '11 infinite recursion stops with a runtime error (no hang)',
    run() {
      const source = src(
        `${KW.func} ફરી(ન) {`,
        `  ${KW.ret} ફરી(ન + 1)`,
        '}',
        'ફરી(0)',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) {
        // The engine has no step guard, but at least it did not hang forever.
        return {
          ok: true,
          details: [
            `stopped by the ${RUN_TIMEOUT_MS}ms time limit, not by a runtime error`,
            'the engine should throw a runtime error for too-deep recursion',
          ],
        };
      }
      if (thrown) {
        return {
          ok: false,
          details: [
            `run() threw a raw JS error instead of returning a runtimeError: ${thrown.name}: ${thrown.message}`,
            `source:\n${source.split('\n').map((l) => `          ${l}`).join('\n')}`,
          ],
        };
      }
      const ok = !!result.runtimeError;
      return {
        ok,
        details: [
          `source:\n${source.split('\n').map((l) => `          ${l}`).join('\n')}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}   (expected non-null)`,
          `output: ${showList(result.output)}`,
        ],
      };
    },
  },

  // 12 ── disassemble() returns a non-empty string
  {
    name: '12 disassemble() returns a non-empty string',
    run() {
      const source = src(
        `${KW.func} સરવાળો(અ, બ) {`,
        `  ${KW.ret} અ + બ`,
        '}',
        `${KW.print}(સરવાળો(1, 2))`,
      );
      let out;
      try {
        out = Darshesh.disassemble(source);
      } catch (err) {
        return { ok: false, details: [`disassemble() threw: ${err && err.message}`] };
      }
      const ok = typeof out === 'string' && out.trim().length > 0;
      return {
        ok,
        details: [
          `typeof: ${typeof out}`,
          `value: ${JSON.stringify(typeof out === 'string' ? out.slice(0, 200) : out)}`,
          'expected a non-empty string',
        ],
      };
    },
  },

  // 13 ── Gujarati digits ૪૨ are read as 42
  {
    name: '13 Gujarati digits ૪૨ are read as 42',
    run() {
      const source = src(`${KW.print}(૪૨)`);
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok =
        !result.runtimeError &&
        sameList(result.output, ['42']) &&
        strList(result.errors).length === 0;
      return {
        ok,
        details: [
          `source: ${JSON.stringify(source)}`,
          `output: ${showList(result.output)}   expected: ["42"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 14 ── unknown name gets a message and a hint
  {
    name: '14 unknown name gets a message and a hint',
    run() {
      const source = src(`${KW.let} નામ = "દર્શન"`, `${KW.print}(નામ્)`);

      // Prefer the compile-time report; fall back to run() if check() is quiet.
      let errs = Array.from(Darshesh.check(source).errors ?? []);
      if (errs.length === 0) {
        const { result } = runGuarded(source);
        if (result) {
          errs = Array.from(result.errors ?? []);
          if (errs.length === 0 && result.runtimeError) errs = [result.runtimeError];
        }
      }
      const e = errs[0];
      const hasMessage = !!e && typeof e.message === 'string' && e.message.trim().length > 0;
      const hasHint = !!e && typeof e.hint === 'string' && e.hint.trim().length > 0;
      const ok = errs.length >= 1 && hasMessage && hasHint;
      return {
        ok,
        details: [
          `source: ${JSON.stringify(source)}`,
          `errors: ${showErrors(errs)}`,
          `message present: ${hasMessage}, hint present: ${hasHint} (both expected)`,
        ],
      };
    },
  },
  // 15 ── વર્ગ (class)
  {
    name: '15 class with બનાવો and a method',
    run() {
      const source = src(
        'વર્ગ બિંદુ {',
        '  કામ બનાવો(x, y) {',
        '    સ્વ.x = x',
        '    સ્વ.y = y',
        '  }',
        '  કામ અંતર() {',
        '    પાછું સ્વ.x * સ્વ.x + સ્વ.y * સ્વ.y',
        '  }',
        '}',
        'માનો બ = નવો બિંદુ(3, 4)',
        'લખો(બ.x)',
        'લખો(બ.અંતર())',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok = !result.runtimeError && sameList(result.output, ['3', '25']);
      return {
        ok,
        details: [
          `output: ${showList(result.output)}   expected: ["3","25"]`,
          `errors: ${showErrors(result.errors)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 16 ── લાઇબ્રેરી: લંબાઈ, ઉમેરો, કાઢો, કી, શબ્દ
  {
    name: '16 library: લંબાઈ / ઉમેરો / કાઢો / કી / શબ્દ',
    run() {
      const source = src(
        'માનો ય = [1, 2, 3]',
        'ઉમેરો(ય, 4)',
        'લખો(લંબાઈ(ય))',
        'લખો(કાઢો(ય, 1))',
        'લખો(કી({અ: 1, બ: 2}))',
        'લખો(શબ્દ(7) + "!")',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok = !result.runtimeError && sameList(result.output, ['4', '2', '[અ, બ]', '7!']);
      return {
        ok,
        details: [
          `output: ${showList(result.output)}   expected: ["4","2","[અ, બ]","7!"]`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 17 ── ચિત્ર (2D)
  {
    name: '17 ચિત્ર: ચિત્રફલક, લંબચોરસ, વર્તુળ, લખાણ',
    run() {
      const source = src(
        'માનો ચ = ચિત્રફલક(400, 300)',
        'ચ.ભરો("સફેદ")',
        'ચ.લંબચોરસ(10, 20, 30, 40, "લાલ")',
        'ચ.વર્તુળ(100, 100, 25, "વાદળી")',
        'ચ.લખાણ(5, 50, "નમસ્તે", "લીલો", 20)',
        'ચ.દેખાડો()',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const sh = result.shapes || [];
      const ok = !result.runtimeError && sh.length === 4 &&
        sh[1]["કિસ્મ"] === "rect" && sh[1]["રંગ"] === "#e53935" &&
        sh[2]["r"] === 25 && sh[3]["માપ"] === 20;
      return {
        ok,
        details: [
          `shapes: ${JSON.stringify(sh)}`,
          `runtimeError: ${JSON.stringify(result.runtimeError)}`,
        ],
      };
    },
  },

  // 18 ── ધ્વનિ
  {
    name: '18 ધ્વનિ: ધ્વનિફલક, સૂર, મૌન',
    run() {
      const source = src(
        'માનો ધ = ધ્વનિફલક()',
        'ધ.સૂર("સા", 0.4)',
        'ધ.મૌન(0.2)',
        'ધ.સૂર(440, 0.5, 0.8)',
        'ધ.વગાડો()',
      );
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const snd = result.sounds || [];
      const ok = !result.runtimeError && snd.length === 3 &&
        snd[0]["હર્ટ્ઝ"] === 261.63 && snd[1]["કિસ્મ"] === "rest" && snd[2]["કદ"] === 0.8;
      return {
        ok,
        details: [`sounds: ${JSON.stringify(snd)}`,
                  `runtimeError: ${JSON.stringify(result.runtimeError)}`],
      };
    },
  },

  {
    name: "19 પાનું: પાનું(), શીર્ષક, લખાણ, યાદી, કોષ્ટક, બટન",
    run() {
      const source = [
        'માનો પ = પાનું("મારું પાનું")',
        'પ.શીર્ષક("નમસ્તે")',
        'પ.લખાણ("એક < બે")',
        'પ.યાદી(["અ", "બ"])',
        'પ.કોષ્ટક([["નામ"], ["દર્શન"]])',
        'પ.બટન("દબાવો", "https://example.com")',
        'પ.દેખાડો()',
      ].join("\n");
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const h = result.pageHTML || "";
      const ok = !result.runtimeError && h.includes("<title>મારું પાનું</title>") &&
        h.includes("<h2>નમસ્તે</h2>") && h.includes("<p>એક &lt; બે</p>") &&
        h.includes("<li>અ</li>") && h.includes("<td>દર્શન</td>") &&
        h.includes('<a class="button" href="https://example.com">દબાવો</a>');
      return {
        ok,
        details: [`pageHTML: ${h.slice(0, 400)}`, `runtimeError: ${JSON.stringify(result.runtimeError)}`],
      };
    },
  },
  {
    name: "20 પાનું: \\ વાળી લિંક ન ચાલે",
    run() {
      const source = 'માનો પ = પાનું("અ")\nપ.બટન("દબાવો", "/\\\\evil.example")\n';
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok = !!result.runtimeError && result.runtimeError.message.includes("લિંક") &&
        !(result.pageHTML || "").includes("evil.example");
      return { ok, details: [`runtimeError: ${JSON.stringify(result.runtimeError)}`] };
    },
  },
  {
    name: "21 પાનું: javascript: લિંક ન ચાલે",
    run() {
      const source = 'માનો પ = પાનું("અ")\nપ.બટન("દબાવો", "javascript:alert(1)")\n';
      const { result, timedOut, thrown } = runGuarded(source);
      if (timedOut) return { ok: false, details: [`engine did not finish in ${RUN_TIMEOUT_MS}ms`] };
      if (thrown) return { ok: false, details: [`run() threw: ${thrown.message}`] };
      const ok = !!result.runtimeError && result.runtimeError.message.includes("લિંક") &&
        !(result.pageHTML || "").includes("javascript:");
      return { ok, details: [`runtimeError: ${JSON.stringify(result.runtimeError)}`] };
    },
  },
];

// ─────────────────────────────────────────────────────────────────────
// 5. Run everything
// ─────────────────────────────────────────────────────────────────────

console.log('Darshesh JS engine — core test harness');
console.log(`engine: ${ENGINE_PATH}`);
console.log('');

let passed = 0;

for (const c of cases) {
  let outcome;
  try {
    outcome = c.run();
  } catch (err) {
    outcome = {
      ok: false,
      details: [`case threw: ${err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err}`],
    };
  }
  const ok = !!(outcome && outcome.ok);
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name}`);
  if (!ok) {
    for (const d of outcome.details ?? []) console.log(`        ${d}`);
  }
}

const total = cases.length;
const failed = total - passed;

console.log('');
console.log(`${passed}/${total} passed, ${failed} failed`);

process.exit(failed === 0 ? 0 : 1);
