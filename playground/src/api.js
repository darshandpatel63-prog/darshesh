/* દર્શેશ — જાહેર API (JavaScript). એક જ એન્જિન વપરાય, એટલે check() ઝડપી બને. */
var Darshesh = (function () {
  "use strict";

  var engine = new DarsheshEngine.Engine();

  function check(source) {
    var r = engine.check(source, false);
    return {
      ok: r.errors.length === 0,
      errors: r.errors,
      reRead: r.reRead,
      reused: r.reused
    };
  }

  function run(source) {
    var r = engine.check(source, false);
    if (r.errors.length) {
      return { output: [], errors: r.errors, runtimeError: null, shapes: [], canvasSize: null,
               sounds: [], page: null, pageHTML: null };
    }
    var code = DarsheshCompiler.compileProgram(r.statements);
    var res = DarsheshVM.run(code);
    return {
      output: res.lines,
      errors: [],
      runtimeError: res.runtimeError,
      shapes: res.shapes || [],
      canvasSize: res.canvasSize || null,
      sounds: res.sounds || [],
      page: res.page || null,
      pageHTML: res.pageHTML || null
    };
  }

  function fmtConst(v) {
    if (typeof v === "string") return '"' + v + '"';
    if (v === null || v === undefined) return "શૂન્ય";
    if (v === true) return "સાચું";
    if (v === false) return "ખોટું";
    if (Array.isArray(v)) return "[" + v.map(fmtConst).join(", ") + "]";
    if (typeof v === "object") return "<કોડ>";
    return String(v);
  }

  function disassemble(source) {
    var r = engine.check(source, false);
    if (r.errors.length) {
      return "ભૂલ છે, એટલે બાઇટકોડ બનતો નથી:\n" + r.errors.map(function (e) {
        return "  લીટી " + e.line + ": " + e.message;
      }).join("\n");
    }

    var code = DarsheshCompiler.compileProgram(r.statements);
    var out = [];
    for (var i = 0; i < code.instrs.length; i++) {
      var op = code.instrs[i][0];
      var arg = code.instrs[i][1];
      var line = code.instrs[i][2];
      var argText = (arg === null || arg === undefined)
        ? ""
        : (Array.isArray(arg) ? "(" + arg.join(", ") + ")" : String(arg));
      out.push(
        String(i).padStart(4) + "  " + String(op).padEnd(10) + " " +
        argText.padEnd(6) + "  # લીટી " + line
      );
    }
    out.push("");
    out.push("સંખ્યાઓ/શબ્દો: " + code.consts.map(fmtConst).join(", "));
    out.push("નામ: " + code.names.join(", "));
    return out.join("\n");
  }

  return { check: check, run: run, disassemble: disassemble };
})();
