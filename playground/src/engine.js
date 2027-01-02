/* દર્શેશ ભૂલ એન્જિન (JavaScript) — લીટી હેશ + ટોકન કેશ, એક જ વારમાં બધી ભૂલો.
   Port of darshesh/engine.py */
var DarsheshEngine = (function () {
  "use strict";

  var BUILTINS = Object.create(null);
  ["લખો", "લંબાઈ", "ઉમેરો", "કાઢો", "કી", "શબ્દ", "ચિત્રફલક", "ધ્વનિફલક", "પાનું"].forEach(function (n) { BUILTINS[n] = 1; });

  function hashLine(s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + "-" + s.length;
  }

  /* ---------- નામની ચકાસણી ---------- */

  function copyScope(scope) {
    var out = Object.create(null);   /* toString/constructor નામ ચાલે નહીં */
    for (var k in scope) if (Object.prototype.hasOwnProperty.call(scope, k)) out[k] = true;
    return out;
  }

  function collect(stmts, scope) {
    for (var i = 0; i < stmts.length; i++) {
      var s = stmts[i];
      if (s.type === "Let" || s.type === "Func" || s.type === "Class") scope[s.name] = true;
    }
  }

  function levenshtein(a, b) {
    var m = a.length, n = b.length, prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
                          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur.slice();
    }
    return prev[n];
  }

  function closest(name, scope) {
    var best = null, bestRatio = 0.5;
    for (var k in scope) {
      if (!Object.prototype.hasOwnProperty.call(scope, k)) continue;
      var d = levenshtein(name, k);
      var ratio = 1 - d / Math.max(name.length, k.length, 1);
      if (ratio >= bestRatio) { bestRatio = ratio; best = k; }
    }
    return best;
  }

  function hintFor(name, scope) {
    var near = closest(name, scope);
    return near ? "શું તમે '" + near + "' કહેવા માંગતા હતા?" : null;
  }

  var MAX_EXPR_DEPTH = 200;

  function checkExpr(e, scope, errors, depth) {
    depth = depth || 0;
    if (!e) return;
    if (depth > MAX_EXPR_DEPTH) {
      errors.push({ line: e.line, col: 1,
                    message: "આ અભિવ્યક્તિ ઘણી લાંબી છે (મર્યાદા 200).",
                    hint: "લીટીને નાના ટુકડામાં તોડો." });
      return;
    }
    switch (e.type) {
      case "Name":
        if (!scope[e.name]) {
          errors.push({ line: e.line, col: 1, message: "'" + e.name + "' ક્યાંય બનાવ્યું નથી.",
                        hint: hintFor(e.name, scope) });
        }
        break;
      case "BinOp":
        checkExpr(e.left, scope, errors, depth + 1);
        checkExpr(e.right, scope, errors, depth + 1);
        break;
      case "UnOp":
        checkExpr(e.operand, scope, errors, depth + 1);
        break;
      case "Call":
        if (e.callee.type === "Name") {
          if (!scope[e.callee.name]) {
            errors.push({ line: e.line, col: 1,
                          message: "'" + e.callee.name + "' નામનું કામ (function) મળ્યું નથી.",
                          hint: hintFor(e.callee.name, scope) });
          }
        } else {
          checkExpr(e.callee, scope, errors, depth + 1);
        }
        for (var i = 0; i < e.args.length; i++) checkExpr(e.args[i], scope, errors, depth + 1);
        break;

      case "Member":
        checkExpr(e.object, scope, errors, depth + 1);
        break;

      case "New":
        if (!scope[e.class_name]) {
          errors.push({ line: e.line, col: 1,
                        message: "'" + e.class_name + "' નામનો વર્ગ મળ્યો નથી.", hint: null });
        }
        for (var m = 0; m < e.args.length; m++) checkExpr(e.args[m], scope, errors, depth + 1);
        break;
      case "ListLit":
        for (var j = 0; j < e.items.length; j++) checkExpr(e.items[j], scope, errors, depth + 1);
        break;
      case "MapLit":
        for (var k = 0; k < e.pairs.length; k++) checkExpr(e.pairs[k][1], scope, errors, depth + 1);
        break;
      default:
        break;
    }
  }

  function checkStmt(s, scope, errors) {
    switch (s.type) {
      case "Let": checkExpr(s.value, scope, errors); break;
      case "ExprStmt": checkExpr(s.expr, scope, errors); break;
      case "If":
        checkExpr(s.cond, scope, errors);
        checkBlock(s.then, scope, errors);
        checkBlock(s.orelse, scope, errors);
        break;
      case "While":
        checkExpr(s.cond, scope, errors);
        checkBlock(s.body, scope, errors);
        break;
      case "ForEach": {
        checkExpr(s.iterable, scope, errors);
        var sc = copyScope(scope);
        sc[s["var"]] = true;
        checkBlock(s.body, sc, errors);
        break;
      }
      case "Func": {
        var sc2 = copyScope(scope);
        for (var i = 0; i < s.params.length; i++) sc2[s.params[i]] = true;
        checkBlock(s.body, sc2, errors);
        break;
      }
      case "Class": {
        for (var mi = 0; mi < s.methods.length; mi++) {
          var m = s.methods[mi];
          var sc3 = copyScope(scope);
          for (var pi = 0; pi < m.params.length; pi++) sc3[m.params[pi]] = true;
          sc3["સ્વ"] = true;
          checkBlock(m.body, sc3, errors);
        }
        break;
      }
      case "SetMember":
        checkExpr(s.object, scope, errors);
        checkExpr(s.value, scope, errors);
        break;
      case "Return":
        if (s.value) checkExpr(s.value, scope, errors);
        break;
      default:
        break;
    }
  }

  function checkBlock(stmts, outer, errors) {
    var scope = copyScope(outer);
    collect(stmts, scope);
    for (var i = 0; i < stmts.length; i++) checkStmt(stmts[i], scope, errors);
  }

  function checkNames(stmts) {
    var errors = [];
    checkBlock(stmts, BUILTINS, errors);
    return errors;
  }

  /* ---------- એન્જિન ---------- */

  function Engine() { this.cache = {}; }

  Engine.prototype.check = function (source, full) {
    var lines = String(source).split("\n");
    var issues = [], reRead = [], bad = {}, tokens = [];
    var i, t;

    for (i = 0; i < lines.length; i++) {
      var idx = i + 1;
      var line = lines[i];
      var h = hashLine(line);
      var cached = full ? null : this.cache[h];
      var toks;

      if (cached) {
        toks = [];
        for (t = 0; t < cached.length; t++) {
          toks.push({ kind: cached[t].kind, value: cached[t].value, line: idx, col: cached[t].col });
        }
      } else {
        var r = DarsheshLexer.lexLine(line, idx);
        toks = r.tokens;
        var keep = [];
        for (t = 0; t < toks.length; t++) {
          keep.push({ kind: toks[t].kind, value: toks[t].value, line: 0, col: toks[t].col });
        }
        if (this.cacheSize === undefined) this.cacheSize = 0;
        if (this.cacheSize > 5000) { this.cache = {}; this.cacheSize = 0; }  /* કેશ પર મર્યાદા */
        this.cache[h] = keep;
        this.cacheSize++;
        reRead.push(idx);
        for (t = 0; t < r.errors.length; t++) {
          issues.push(r.errors[t]);
          bad[r.errors[t].line] = true;
        }
      }

      for (t = 0; t < toks.length; t++) tokens.push(toks[t]);
      tokens.push({ kind: "NEWLINE", value: null, line: idx, col: line.length + 1 });
    }

    tokens.push({ kind: "EOF", value: null, line: lines.length, col: 0 });

    var parsed = DarsheshParser.parse(tokens);
    for (i = 0; i < parsed.errors.length; i++) {
      var pe = parsed.errors[i];
      if (bad[pe.line]) continue;              /* એ જ લીટીની લખાણ ભૂલ ફરી ન દેખાય */
      issues.push(pe);
      bad[pe.line] = true;
    }

    var nameErrors = checkNames(parsed.statements);
    for (i = 0; i < nameErrors.length; i++) {
      if (!bad[nameErrors[i].line]) issues.push(nameErrors[i]);
    }

    issues.sort(function (a, b) {
      return (a.line - b.line) || (a.col - b.col);
    });

    return {
      errors: issues,
      reRead: reRead,
      reused: lines.length - reRead.length,
      statements: parsed.statements
    };
  };

  return { Engine: Engine, hashLine: hashLine };
})();
