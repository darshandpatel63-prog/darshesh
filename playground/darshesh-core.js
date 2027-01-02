/* દર્શેશ લેક્સર (JavaScript) — ગુજરાતી કોડને ટોકનમાં તોડે છે.
   Port of darshesh/lexer.py — same rules, same Gujarati error messages. */
var DarsheshLexer = (function () {
  "use strict";

  /* Object.create(null) — નહીંતર toString/constructor જેવા નામ પણ કીવર્ડ ગણાય */
  var KEYWORDS = Object.create(null);
  ["માનો", "જો", "તો", "નહીંતર", "જ્યાં", "સુધી", "દરેક", "માટે", "કામ",
   "પાછું", "વર્ગ", "સાચું", "ખોટું", "શૂન્ય", "અને", "અથવા", "નહીં", "નવો"
  ].forEach(function (k) { KEYWORDS[k] = 1; });

  var ONE_CHAR_OPS = "+-*/%=<>(){}[],:.";
  var ESCAPES = { "n": "\n", "t": "\t", '"': '"', "\\": "\\" };

  var RE_LETTER = /^\p{L}$/u;
  var RE_MARK = /^\p{M}$/u;
  var RE_DIGIT = /^\p{Nd}$/u;

  function isMark(ch) { return RE_MARK.test(ch); }
  function isDigit(ch) { return RE_DIGIT.test(ch); }
  function isNameStart(ch) { return ch === "_" || RE_LETTER.test(ch); }
  function isNameChar(ch) { return ch === "_" || RE_LETTER.test(ch) || isDigit(ch) || isMark(ch); }

  /* ગુજરાતી અંક ૦-૯ (U+0AE6..U+0AEF) અને 0-9 બંને → ASCII અંક */
  /* Python ના repr() જેવું જ — ભૂલનો સંદેશ બંને યંત્રમાં સરખો રહે */
  function pyRepr(ch) {
    if (ch === "'") return "\"'\"";
    if (ch === '"') return "'\"'";
    return "'" + ch + "'";
  }

  function digitValue(ch) {
    var c = ch.charCodeAt(0);
    if (c >= 48 && c <= 57) return ch;
    if (c >= 0x0AE6 && c <= 0x0AEF) return String(c - 0x0AE6);
    return "0";
  }

  function lexLine(line, lineNo) {
    var tokens = [], errors = [];
    var i = 0, n = line.length;

    while (i < n) {
      var ch = line[i];

      if (ch === " " || ch === "\t" || ch === "\r") { i++; continue; }

      if (ch === "#") break;                                  /* ટિપ્પણી */

      if (ch === '"') {                                       /* શબ્દ */
        var j = i + 1, buf = "", closed = false;
        while (j < n) {
          if (line[j] === "\\" && j + 1 < n) {
            var e = line[j + 1];
            buf += (ESCAPES[e] !== undefined ? ESCAPES[e] : e);
            j += 2;
            continue;
          }
          if (line[j] === '"') { closed = true; break; }
          buf += line[j];
          j++;
        }
        if (!closed) {
          errors.push({
            line: lineNo, col: i + 1,
            message: 'શબ્દ બંધ થયો નથી (" ખૂટે છે).',
            hint: 'લીટીના અંતે " ઉમેરો.'
          });
          break;
        }
        tokens.push({ kind: "STRING", value: buf, line: lineNo, col: i + 1 });
        i = j + 1;
        continue;
      }

      if (isDigit(ch)) {                                      /* સંખ્યા */
        var k = i;
        while (k < n && isDigit(line[k])) k++;
        var isFloat = false;
        if (k + 1 < n && line[k] === "." && isDigit(line[k + 1])) {
          isFloat = true;
          k++;
          while (k < n && isDigit(line[k])) k++;
        }
        if (k - i > 60) {
          errors.push({
            line: lineNo, col: i + 1,
            message: "સંખ્યા ઘણી મોટી છે (60 અંકથી વધુ ન ચાલે).",
            hint: null
          });
          i = k;
          continue;
        }
        var raw = "";
        for (var q = i; q < k; q++) raw += (line[q] === "." ? "." : digitValue(line[q]));
        tokens.push({
          kind: "NUMBER",
          value: isFloat ? parseFloat(raw) : parseInt(raw, 10),
          line: lineNo, col: i + 1
        });
        i = k;
        continue;
      }

      if (isNameStart(ch)) {                                  /* નામ કે કીવર્ડ */
        var m = i;
        while (m < n && isNameChar(line[m])) m++;
        var word = line.slice(i, m);
        tokens.push({
          kind: KEYWORDS[word] ? "KW" : "NAME",
          value: word, line: lineNo, col: i + 1
        });
        i = m;
        continue;
      }

      var two = line.slice(i, i + 2);
      if (two === "==" || two === "!=" || two === "<=" || two === ">=") {
        tokens.push({ kind: "OP", value: two, line: lineNo, col: i + 1 });
        i += 2;
        continue;
      }

      if (ONE_CHAR_OPS.indexOf(ch) >= 0) {
        tokens.push({ kind: "OP", value: ch, line: lineNo, col: i + 1 });
        i++;
        continue;
      }

      errors.push({
        line: lineNo, col: i + 1,
        message: "આ ચિહ્ન કોડમાં ન ચાલે: " + pyRepr(ch),
        hint: null
      });
      i++;
    }

    return { tokens: tokens, errors: errors };
  }

  return { lexLine: lexLine, KEYWORDS: KEYWORDS };
})();

/* દર્શેશ પાર્સર (JavaScript) — ટોકનમાંથી વૃક્ષ બનાવે છે.
   ભૂલ મળે તો સ્ટેટમેન્ટની સરહદ પર પાછું આવે, એટલે એક જ પાસમાં બધી ભૂલો મળે.
   Port of darshesh/parser.py */
var DarsheshParser = (function () {
  "use strict";

  var MAX_DEPTH = 100;

  function Fail(message, token, hint) {
    this.message = message;
    this.token = token;
    this.hint = hint || null;
  }

  function Parser(tokens) {
    this.toks = tokens;
    this.i = 0;
    this.errors = [];
    this.depth = 0;
  }

  Parser.prototype.peek = function (k) {
    var j = this.i + (k || 0);
    return j < this.toks.length ? this.toks[j] : this.toks[this.toks.length - 1];
  };

  Parser.prototype.atEnd = function () { return this.peek().kind === "EOF"; };

  Parser.prototype.advance = function () {
    var t = this.peek();
    if (t.kind !== "EOF") this.i++;
    return t;
  };

  Parser.prototype.check = function (kind, value) {
    var t = this.peek();
    return t.kind === kind && (value === undefined || t.value === value);
  };

  Parser.prototype.accept = function (kind, value) {
    if (this.check(kind, value)) return this.advance();
    return null;
  };

  function showValue(v) {
    return typeof v === "string" ? "'" + v + "'" : String(v);
  }

  Parser.prototype.expect = function (kind, value, what) {
    var t = this.peek();
    if (t.kind === kind && (value === undefined || t.value === value)) return this.advance();
    var found = (t.kind === "NEWLINE") ? "લીટીનો અંત" : showValue(t.value);
    throw new Fail((what || value || kind) + " જોઈએ, પણ " + found + " મળ્યું.", t);
  };

  Parser.prototype.skipNewlines = function () {
    while (this.check("NEWLINE")) this.advance();
  };

  /* ભૂલ પછી આગળના સ્ટેટમેન્ટની સરહદ સુધી કૂદો */
  Parser.prototype.recover = function () {
    var depth = 0;
    while (!this.atEnd()) {
      var t = this.peek();
      if (t.kind === "NEWLINE" && depth === 0) { this.advance(); return; }
      if (t.kind === "OP" && t.value === "}") {
        if (depth === 0) return;
        depth--;
      } else if (t.kind === "OP" && t.value === "{") {
        depth++;
      }
      this.advance();
    }
  };

  Parser.prototype.program = function () {
    var stmts = [];
    while (!this.atEnd()) {
      this.skipNewlines();
      if (this.atEnd()) break;
      if (this.check("OP", "}")) {
        var t = this.peek();
        this.errors.push({ line: t.line, col: t.col, message: "વધારાનું } મળ્યું.", hint: "આ } દૂર કરો." });
        this.advance();
        continue;
      }
      try {
        stmts.push(this.statement());
      } catch (e) {
        if (!(e instanceof Fail)) throw e;
        this.errors.push({ line: e.token.line, col: e.token.col, message: e.message, hint: e.hint });
        this.recover();
      }
    }
    return stmts;
  };

  Parser.prototype.block = function () {
    this.expect("OP", "{", "{");
    var stmts = [];
    while (true) {
      this.skipNewlines();
      if (this.check("OP", "}") || this.atEnd()) break;
      try {
        stmts.push(this.statement());
      } catch (e) {
        if (!(e instanceof Fail)) throw e;
        this.errors.push({ line: e.token.line, col: e.token.col, message: e.message, hint: e.hint });
        this.recover();
      }
    }
    if (!this.check("OP", "}")) {
      var t = this.peek();
      throw new Fail("બ્લોક બંધ થયો નથી: } ખૂટે છે.", t, "બ્લોકના અંતે } ઉમેરો.");
    }
    this.advance();
    return stmts;
  };

  /* ---------- વાક્યો ---------- */

  Parser.prototype.statement = function () {
    var t = this.peek();
    if (t.kind === "KW" && t.value === "માનો") return this.letStmt();
    if (t.kind === "KW" && t.value === "જો") return this.ifStmt();
    if (t.kind === "KW" && t.value === "જ્યાં") return this.whileStmt();
    if (t.kind === "KW" && t.value === "દરેક") return this.forStmt();
    if (t.kind === "KW" && t.value === "કામ") return this.funcStmt();
    if (t.kind === "KW" && t.value === "પાછું") {
      this.advance();
      if (this.check("NEWLINE") || this.atEnd() || this.check("OP", "}")) {
        return { type: "Return", line: t.line, value: null };
      }
      return { type: "Return", line: t.line, value: this.expr() };
    }
    if (t.kind === "KW" && t.value === "વર્ગ") return this.classStmt();

    var expr = this.expr();
    if (this.check("OP", "=")) {
      var eq = this.advance();
      var value = this.expr();
      this.endOfStatement();
      if (expr.type !== "Member") {
        throw new Fail("'=' ની ડાબે ફક્ત વસ્તુનો ભાગ લખાય (જેમ કે સ્વ.x).", eq);
      }
      return { type: "SetMember", line: expr.line, object: expr.object, name: expr.name, value: value };
    }
    var node = { type: "ExprStmt", line: t.line, expr: expr };
    this.endOfStatement();
    return node;
  };

  Parser.prototype.classStmt = function () {
    var kw = this.advance();
    var name = this.expect("NAME", undefined, "વર્ગનું નામ");
    this.expect("OP", "{", "{");
    var methods = [];
    while (true) {
      this.skipNewlines();
      if (this.check("OP", "}") || this.atEnd()) break;
      if (this.check("KW", "કામ")) {
        try {
          methods.push(this.funcStmt());
        } catch (e) {
          if (!(e instanceof Fail)) throw e;
          this.errors.push({ line: e.token.line, col: e.token.col, message: e.message, hint: e.hint });
          this.recover();
        }
      } else {
        var t = this.peek();
        this.errors.push({ line: t.line, col: t.col,
                           message: "વર્ગમાં ફક્ત કામ (method) લખાય.",
                           hint: "દરેક ભાગને  કામ નામ() { }  માં લખો." });
        this.recover();
      }
    }
    if (!this.check("OP", "}")) {
      var t2 = this.peek();
      throw new Fail("વર્ગ બંધ થયો નથી: } ખૂટે છે.", t2, "વર્ગના અંતે } ઉમેરો.");
    }
    this.advance();
    return { type: "Class", line: kw.line, name: name.value, methods: methods };
  };

  Parser.prototype.endOfStatement = function () {
    if (this.check("NEWLINE")) { this.advance(); return; }
    if (this.atEnd() || this.check("OP", "}")) return;
    var t = this.peek();
    throw new Fail("લીટી પૂરી થઈ નથી — વધારાનું " + showValue(t.value) + " મળ્યું.", t,
                   "લીટીના અંતે નવી લીટી કરો.");
  };

  Parser.prototype.letStmt = function () {
    var kw = this.advance();
    var name = this.expect("NAME", undefined, "ચલનું નામ");
    this.expect("OP", "=", "=");
    var value = this.expr();
    this.endOfStatement();
    return { type: "Let", line: kw.line, name: name.value, value: value };
  };

  Parser.prototype.ifStmt = function () {
    var kw = this.advance();
    var cond = this.expr();
    this.expect("KW", "તો", "તો");
    var then = this.block();
    var orelse = [];
    var save = this.i;
    this.skipNewlines();
    if (this.check("KW", "નહીંતર")) {
      this.advance();
      if (this.check("KW", "જો")) {
        orelse = [this.ifStmt()];
      } else {
        orelse = this.block();
      }
    } else {
      this.i = save;
    }
    return { type: "If", line: kw.line, cond: cond, then: then, orelse: orelse };
  };

  Parser.prototype.whileStmt = function () {
    var kw = this.advance();
    this.expect("KW", "સુધી", "સુધી");
    var cond = this.expr();
    var body = this.block();
    return { type: "While", line: kw.line, cond: cond, body: body };
  };

  Parser.prototype.forStmt = function () {
    var kw = this.advance();
    var v = this.expect("NAME", undefined, "દરેક પછી ચલનું નામ");
    this.expect("KW", "માટે", "માટે");
    var it = this.expr();
    var body = this.block();
    return { type: "ForEach", line: kw.line, var: v.value, iterable: it, body: body };
  };

  Parser.prototype.funcStmt = function () {
    var kw = this.advance();
    var name = this.expect("NAME", undefined, "કામનું નામ");
    this.expect("OP", "(", "(");
    var params = [];
    if (!this.check("OP", ")")) {
      while (true) {
        var p = this.expect("NAME", undefined, "પરિમાણનું નામ");
        params.push(p.value);
        if (!this.accept("OP", ",")) break;
      }
    }
    this.expect("OP", ")", ")");
    var body = this.block();
    return { type: "Func", line: kw.line, name: name.value, params: params, body: body };
  };

  /* ---------- અભિવ્યક્તિઓ ---------- */

  Parser.prototype.enter = function () {
    this.depth++;
    if (this.depth > MAX_DEPTH) {
      this.depth--;
      throw new Fail("કૌંસ કે ઓપરેટર ઘણા ઊંડા છે (મર્યાદા 100).", this.peek(),
                     "આ લીટીને નાના ટુકડામાં તોડો.");
    }
  };

  Parser.prototype.expr = function () {
    this.enter();
    try {
      return this.orExpr();
    } finally {
      this.depth--;
    }
  };

  Parser.prototype.orExpr = function () {
    var node = this.andExpr();
    while (this.check("KW", "અથવા")) {
      var op = this.advance();
      node = { type: "BinOp", line: op.line, op: "અથવા", left: node, right: this.andExpr() };
    }
    return node;
  };

  Parser.prototype.andExpr = function () {
    var node = this.cmpExpr();
    while (this.check("KW", "અને")) {
      var op = this.advance();
      node = { type: "BinOp", line: op.line, op: "અને", left: node, right: this.cmpExpr() };
    }
    return node;
  };

  Parser.prototype.cmpExpr = function () {
    var node = this.addExpr();
    while (this.peek().kind === "OP" &&
           ["==", "!=", "<", ">", "<=", ">="].indexOf(this.peek().value) >= 0) {
      var op = this.advance();
      node = { type: "BinOp", line: op.line, op: op.value, left: node, right: this.addExpr() };
    }
    return node;
  };

  Parser.prototype.addExpr = function () {
    var node = this.mulExpr();
    while (this.peek().kind === "OP" && (this.peek().value === "+" || this.peek().value === "-")) {
      var op = this.advance();
      node = { type: "BinOp", line: op.line, op: op.value, left: node, right: this.mulExpr() };
    }
    return node;
  };

  Parser.prototype.mulExpr = function () {
    var node = this.unary();
    while (this.peek().kind === "OP" &&
           ["*", "/", "%"].indexOf(this.peek().value) >= 0) {
      var op = this.advance();
      node = { type: "BinOp", line: op.line, op: op.value, left: node, right: this.unary() };
    }
    return node;
  };

  Parser.prototype.unary = function () {
    this.enter();
    try {
      var t = this.peek();
      if (t.kind === "OP" && t.value === "-") {
        this.advance();
        return { type: "UnOp", line: t.line, op: "-", operand: this.unary() };
      }
      if (t.kind === "KW" && t.value === "નહીં") {
        this.advance();
        return { type: "UnOp", line: t.line, op: "નહીં", operand: this.unary() };
      }
      return this.primary();
    } finally {
      this.depth--;
    }
  };

  Parser.prototype.primary = function () {
    return this.postfix(this.primaryBase());
  };

  Parser.prototype.postfix = function (node) {
    while (true) {
      if (this.check("OP", ".")) {
        this.advance();
        var name = this.expect("NAME", undefined, "વસ્તુનું નામ");
        node = { type: "Member", line: node.line, object: node, name: name.value };
      } else if (this.check("OP", "(")) {
        this.advance();
        var args = [];
        if (!this.check("OP", ")")) {
          while (true) {
            args.push(this.expr());
            if (!this.accept("OP", ",")) break;
          }
        }
        this.expect("OP", ")", ")");
        node = { type: "Call", line: node.line, callee: node, args: args };
      } else {
        return node;
      }
    }
  };

  Parser.prototype.primaryBase = function () {
    var t = this.peek();

    if (t.kind === "NUMBER") { this.advance(); return { type: "Number", line: t.line, value: t.value }; }
    if (t.kind === "STRING") { this.advance(); return { type: "String", line: t.line, value: t.value }; }
    if (t.kind === "KW" && t.value === "સાચું") { this.advance(); return { type: "Bool", line: t.line, value: true }; }
    if (t.kind === "KW" && t.value === "ખોટું") { this.advance(); return { type: "Bool", line: t.line, value: false }; }
    if (t.kind === "KW" && t.value === "શૂન્ય") { this.advance(); return { type: "Null", line: t.line }; }

    if (t.kind === "NAME") {
      this.advance();
      return { type: "Name", line: t.line, name: t.value };
    }

    if (t.kind === "KW" && t.value === "નવો") {
      this.advance();
      var cname = this.expect("NAME", undefined, "વર્ગનું નામ");
      var cargs = [];
      if (this.check("OP", "(")) {
        this.advance();
        if (!this.check("OP", ")")) {
          while (true) {
            cargs.push(this.expr());
            if (!this.accept("OP", ",")) break;
          }
        }
        this.expect("OP", ")", ")");
      }
      return { type: "New", line: t.line, class_name: cname.value, args: cargs };
    }

    if (t.kind === "OP" && t.value === "(") {
      this.advance();
      var node = this.expr();
      this.expect("OP", ")", ")");
      return node;
    }

    if (t.kind === "OP" && t.value === "[") {
      this.advance();
      var items = [];
      this.skipNewlines();
      if (!this.check("OP", "]")) {
        while (true) {
          items.push(this.expr());
          if (!this.accept("OP", ",")) break;
          this.skipNewlines();
        }
      }
      this.expect("OP", "]", "]");
      return { type: "ListLit", line: t.line, items: items };
    }

    if (t.kind === "OP" && t.value === "{") {
      this.advance();
      var pairs = [];
      this.skipNewlines();
      if (!this.check("OP", "}")) {
        while (true) {
          var k = this.peek();
          var key;
          if (k.kind === "STRING") { key = this.advance().value; }
          else if (k.kind === "NAME" || k.kind === "KW") { key = String(this.advance().value); }
          else { throw new Fail("કોષ્ટકમાં કી (નામ કે શબ્દ) જોઈએ.", k); }
          this.expect("OP", ":", ":");
          pairs.push([key, this.expr()]);
          if (!this.accept("OP", ",")) break;
          this.skipNewlines();
        }
      }
      this.expect("OP", "}", "}");
      return { type: "MapLit", line: t.line, pairs: pairs };
    }

    throw new Fail("અહીં એક કિંમત કે ચલ જોઈએ.", t, "આ લીટીમાં શું ખૂટે છે તે જુઓ.");
  };

  function parse(tokens) {
    var p = new Parser(tokens);
    var stmts = p.program();
    return { statements: stmts, errors: p.errors };
  }

  return { parse: parse, Parser: Parser };
})();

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

/* દર્શેશ કમ્પાઇલર (JavaScript) — વૃક્ષ (AST) ને બાઇટકોડમાં ફેરવે છે.
   Port of darshesh/compiler.py. સૂચન = [op, arg, line]. */
var DarsheshCompiler = (function () {
  "use strict";

  function Builder(name, params) {
    this.name = name;
    this.params = params ? params.slice() : [];
    this.instrs = [];
    this.consts = [];
    this.names = [];
  }

  Builder.prototype.const = function (v) {
    this.consts.push(v);
    return this.consts.length - 1;
  };

  Builder.prototype.nameIdx = function (n) {
    var i = this.names.indexOf(n);
    if (i >= 0) return i;
    this.names.push(n);
    return this.names.length - 1;
  };

  Builder.prototype.emit = function (op, arg, line) {
    this.instrs.push([op, arg === undefined ? null : arg, line || 0]);
    return this.instrs.length - 1;
  };

  Builder.prototype.patch = function (at, target) { this.instrs[at][1] = target; };
  Builder.prototype.here = function () { return this.instrs.length; };

  Builder.prototype.build = function () {
    return {
      name: this.name,
      params: this.params,
      instrs: this.instrs,
      consts: this.consts,
      names: this.names
    };
  };

  function compileProgram(stmts) {
    var b = new Builder("<મુખ્ય>");
    block(b, stmts);
    b.emit("HALT", null, 0);
    return b.build();
  }

  function block(b, stmts) {
    for (var i = 0; i < stmts.length; i++) stmt(b, stmts[i]);
  }

  function stmt(b, s) {
    var jf, j, start, jx, fb, code;

    switch (s.type) {
      case "Let":
        expr(b, s.value);
        b.emit("STORE", b.nameIdx(s.name), s.line);
        break;

      case "ExprStmt":
        expr(b, s.expr);
        b.emit("POP", null, s.line);
        break;

      case "If":
        expr(b, s.cond);
        jf = b.emit("JMPF", null, s.line);
        block(b, s.then);
        if (s.orelse && s.orelse.length) {
          j = b.emit("JMP", null, s.line);
          b.patch(jf, b.here());
          block(b, s.orelse);
          b.patch(j, b.here());
        } else {
          b.patch(jf, b.here());
        }
        break;

      case "While":
        start = b.here();
        expr(b, s.cond);
        jf = b.emit("JMPF", null, s.line);
        block(b, s.body);
        b.emit("JMP", start, s.line);
        b.patch(jf, b.here());
        break;

      case "ForEach":
        expr(b, s.iterable);
        b.emit("ITER", null, s.line);
        start = b.here();
        jx = b.emit("NEXT", null, s.line);
        b.emit("STORE", b.nameIdx(s["var"]), s.line);
        block(b, s.body);
        b.emit("JMP", start, s.line);
        b.patch(jx, b.here());
        break;

      case "Func":
        fb = new Builder(s.name, s.params);
        block(fb, s.body);
        fb.emit("PUSH", fb.const(null), s.line);
        fb.emit("RET", null, s.line);
        code = fb.build();
        b.emit("MAKE_FUNC", b.const(code), s.line);
        b.emit("STORE", b.nameIdx(s.name), s.line);
        break;

      case "Class": {
        var methods = {};
        for (var mi = 0; mi < s.methods.length; mi++) {
          var m = s.methods[mi];
          var mb = new Builder(m.name, m.params);
          block(mb, m.body);
          mb.emit("PUSH", mb.const(null), m.line);
          mb.emit("RET", null, m.line);
          methods[m.name] = mb.build();
        }
        b.emit("MAKE_CLASS", b.const({ name: s.name, methods: methods }), s.line);
        b.emit("STORE", b.nameIdx(s.name), s.line);
        break;
      }

      case "SetMember":
        expr(b, s.object);
        expr(b, s.value);
        b.emit("SET", b.const(s.name), s.line);
        break;

      case "Return":
        if (s.value === null || s.value === undefined) {
          b.emit("PUSH", b.const(null), s.line);
        } else {
          expr(b, s.value);
        }
        b.emit("RET", null, s.line);
        break;

      default:
        throw new Error("આ વાક્ય કમ્પાઇલ ન થાય: " + JSON.stringify(s));
    }
  }

  function expr(b, e) {
    var i, j, j2;

    switch (e.type) {
      case "Number":
      case "String":
      case "Bool":
        b.emit("PUSH", b.const(e.value), e.line);
        break;

      case "Null":
        b.emit("PUSH", b.const(null), e.line);
        break;

      case "Name":
        b.emit("LOAD", b.nameIdx(e.name), e.line);
        break;

      case "ListLit":
        for (i = 0; i < e.items.length; i++) expr(b, e.items[i]);
        b.emit("LIST", e.items.length, e.line);
        break;

      case "MapLit":
        for (i = 0; i < e.pairs.length; i++) {
          b.emit("PUSH", b.const(e.pairs[i][0]), e.line);
          expr(b, e.pairs[i][1]);
        }
        b.emit("MAP", e.pairs.length, e.line);
        break;

      case "UnOp":
        expr(b, e.operand);
        b.emit("UN", e.op, e.line);
        break;

      case "BinOp":
        if (e.op === "અને") {
          expr(b, e.left);
          j = b.emit("JMPF_POP", null, e.line);
          expr(b, e.right);
          b.emit("BOOL", null, e.line);
          j2 = b.emit("JMP", null, e.line);
          b.patch(j, b.here());
          b.emit("PUSH", b.const(false), e.line);
          b.patch(j2, b.here());
        } else if (e.op === "અથવા") {
          expr(b, e.left);
          j = b.emit("JMPT_POP", null, e.line);
          expr(b, e.right);
          b.emit("BOOL", null, e.line);
          j2 = b.emit("JMP", null, e.line);
          b.patch(j, b.here());
          b.emit("PUSH", b.const(true), e.line);
          b.patch(j2, b.here());
        } else {
          expr(b, e.left);
          expr(b, e.right);
          b.emit("BIN", e.op, e.line);
        }
        break;

      case "Call":
        if (e.callee.type === "Name") {
          for (i = 0; i < e.args.length; i++) expr(b, e.args[i]);
          b.emit("CALL", [b.nameIdx(e.callee.name), e.args.length], e.line);
        } else if (e.callee.type === "Member") {
          expr(b, e.callee.object);
          for (i = 0; i < e.args.length; i++) expr(b, e.args[i]);
          b.emit("CALL_METHOD", [b.const(e.callee.name), e.args.length], e.line);
        } else {
          throw new Error("આ પ્રકારનું કામ બોલાવી ન શકાય.");
        }
        break;

      case "Member":
        expr(b, e.object);
        b.emit("GET", b.const(e.name), e.line);
        break;

      case "New":
        b.emit("LOAD", b.nameIdx(e.class_name), e.line);
        for (i = 0; i < e.args.length; i++) expr(b, e.args[i]);
        b.emit("NEW", e.args.length, e.line);
        break;

      default:
        throw new Error("આ ભાગ કમ્પાઇલ ન થાય: " + JSON.stringify(e));
    }
  }

  return { compileProgram: compileProgram };
})();

/* દર્શેશ બાઇટકોડ યંત્ર (JavaScript) — નાનું સ્ટેક યંત્ર.
   Port of darshesh/vm.py + darshesh/ops.py */
var DarsheshVM = (function () {
  "use strict";

  var MAX_STEPS = 2000000;
  var MAX_CALL_DEPTH = 80;

  function DarsheshRuntimeError(line, message, hint) {
    this.line = line;
    this.message = message;
    this.hint = hint || null;
  }

  /* ---------- વાતાવરણ (scope) ---------- */

  function Env(parent) {
    this.vars = Object.create(null);
    this.parent = parent || null;
  }

  Env.prototype.get = function (name, line) {
    var e = this;
    while (e) {
      if (name in e.vars) return e.vars[name];
      e = e.parent;
    }
    throw new DarsheshRuntimeError(line, "'" + name + "' ક્યાંય બનાવ્યું નથી.");
  };

  Env.prototype.declare = function (name, value) { this.vars[name] = value; };

  Env.prototype.assign = function (name, value) {
    var e = this;
    while (e) {
      if (name in e.vars) { e.vars[name] = value; return; }
      e = e.parent;
    }
    this.vars[name] = value;
  };

  /* ---------- સામાન્ય નિયમો ---------- */

  function truthy(v) { return !!v; }

  function needNumber(v, line, op) {
    if (typeof v !== "number") {
      throw new DarsheshRuntimeError(line, "'" + op + "' માટે સંખ્યા જોઈએ.");
    }
  }

  function binop(op, left, right, line) {
    var i;

    if (op === "+") {
      if (typeof left === "string" && typeof right === "string") return left + right;
      if (typeof left === "string" || typeof right === "string") {
        throw new DarsheshRuntimeError(line, "શબ્દ અને સંખ્યા ભેગા ન થાય.",
                                       "બંનેને શબ્દ બનાવો કે બંને સંખ્યા રાખો.");
      }
      needNumber(left, line, op);
      needNumber(right, line, op);
      return left + right;
    }

    if (op === "-" || op === "*" || op === "/" || op === "%") {
      needNumber(left, line, op);
      needNumber(right, line, op);
      if (op === "-") return left - right;
      if (op === "*") return left * right;
      if (right === 0) {
        throw new DarsheshRuntimeError(line, "શૂન્યથી ભાગ ન થાય.",
                                       "ભાગ આપતા પહેલા ચકાસો કે સંખ્યા શૂન્ય નથી.");
      }
      return op === "/" ? left / right : left % right;
    }

    if (op === "==") return left === right;
    if (op === "!=") return left !== right;

    if (op === "<" || op === ">" || op === "<=" || op === ">=") {
      var bothStrings = (typeof left === "string" && typeof right === "string");
      if (!bothStrings) {
        needNumber(left, line, op);
        needNumber(right, line, op);
      }
      if (op === "<") return left < right;
      if (op === ">") return left > right;
      if (op === "<=") return left <= right;
      return left >= right;
    }

    throw new DarsheshRuntimeError(line, "'" + op + "' હજુ નથી.");
  }

  function show(v, depth) {
    depth = depth || 0;
    if (depth > 40) return "...";
    if (v === null || v === undefined) return "શૂન્ય";
    if (v === true) return "સાચું";
    if (v === false) return "ખોટું";
    if (typeof v === "number") {
      return Number.isInteger(v) ? String(v) : String(v);
    }
    if (Array.isArray(v)) {
      var parts = [];
      for (var i = 0; i < v.length; i++) parts.push(show(v[i], depth + 1));
      return "[" + parts.join(", ") + "]";
    }
    if (v instanceof Canvas) return "<ચિત્રફલક>";
    if (v instanceof SoundBoard) return "<ધ્વનિફલક>";
    if (v instanceof Page) return "<પાનું>";
    if (typeof v === "object") {
      var ps = [];
      for (var k in v) {
        if (Object.prototype.hasOwnProperty.call(v, k)) ps.push(k + ": " + show(v[k], depth + 1));
      }
      return "{" + ps.join(", ") + "}";
    }
    return String(v);
  }

  /* ---------- ભાષાનાં પોતાનાં કામ (builtins) ---------- */

  function Builtin(name, fn) { this.name = name; this.fn = fn; }

  function need(args, n, line, name) {
    if (args.length !== n) {
      throw new DarsheshRuntimeError(line, "'" + name + "' ને " + n + " દલીલ જોઈએ, પણ " + args.length + " મળી.",
                                     "દલીલોની સંખ્યા મેળવો.");
    }
  }

  var BUILTINS = {
    "લખો": function (vm, args) {
      var parts = [];
      for (var i = 0; i < args.length; i++) parts.push(show(args[i]));
      vm.printer(parts.join(" "));
      return null;
    },
    "લંબાઈ": function (vm, args, line) {
      need(args, 1, line, "લંબાઈ");
      var v = args[0];
      if (v instanceof Canvas || v instanceof SoundBoard || v instanceof Page) {
        throw new DarsheshRuntimeError(line, "લંબાઈ ફક્ત યાદી, શબ્દ કે કોષ્ટક પર ચાલે.");
      }
      if (Array.isArray(v) || typeof v === "string" || (v && typeof v === "object")) {
        if (typeof v === "string") return Array.from(v).length;
        if (Array.isArray(v)) return v.length;
        return Object.keys(v).length;
      }
      throw new DarsheshRuntimeError(line, "લંબાઈ ફક્ત યાદી, શબ્દ કે કોષ્ટક પર ચાલે.");
    },
    "ઉમેરો": function (vm, args, line) {
      need(args, 2, line, "ઉમેરો");
      if (!Array.isArray(args[0])) {
        throw new DarsheshRuntimeError(line, "ઉમેરો ને પહેલી દલીલ યાદી જોઈએ.");
      }
      args[0].push(args[1]);
      return args[0];
    },
    "કાઢો": function (vm, args, line) {
      need(args, 2, line, "કાઢો");
      var seq = args[0], i = args[1];
      if (!(Array.isArray(seq) || typeof seq === "string") || typeof i !== "number" || i !== Math.floor(i)) {
        throw new DarsheshRuntimeError(line, "કાઢો(યાદી, ક્રમાંક) જોઈએ.");
      }
      var arr = typeof seq === "string" ? Array.from(seq) : seq;
      if (i < 0 || i >= arr.length) {
        throw new DarsheshRuntimeError(line, "આ ક્રમાંક યાદીમાં નથી.", "ક્રમાંક 0 થી શરૂ થાય છે.");
      }
      return arr[i];
    },
    "કી": function (vm, args, line) {
      need(args, 1, line, "કી");
      if (!args[0] || typeof args[0] !== "object") {
        throw new DarsheshRuntimeError(line, "કી ફક્ત કોષ્ટક પર ચાલે.");
      }
      return Object.keys(args[0]);
    },
    "શબ્દ": function (vm, args, line) {
      need(args, 1, line, "શબ્દ");
      return show(args[0]);
    },
    "પાનું": function (vm, args, line) {
      need(args, 1, line, "પાનું");
      var title = pageText(args[0], line);
      vm.page = { "શીર્ષક": title, "બ્લોક": [] };
      return new Page(vm.page);
    },
    "ધ્વનિફલક": function (vm, args, line) {
      if (args.length) throw new DarsheshRuntimeError(line, "'ધ્વનિફલક' ને કોઈ દલીલ ન જોઈએ.");
      return new SoundBoard(vm.sounds);
    },
    "ચિત્રફલક": function (vm, args, line) {
      need(args, 2, line, "ચિત્રફલક");
      var w = numOf(args[0], line, "ચિત્રફલક");
      var h = numOf(args[1], line, "ચિત્રફલક");
      if (w <= 0 || h <= 0 || w > 4000 || h > 4000) {
        throw new DarsheshRuntimeError(line, "ચિત્રફલકનું માપ 1 થી 4000 વચ્ચે જોઈએ.");
      }
      vm.canvasSize = { w: w, h: h };
      return new Canvas(w, h, vm.shapes);
    }
  };

  /* ---------- ચિત્ર (2D) ---------- */

  var COLOURS = {
    "લાલ": "#e53935", "લીલો": "#43a047", "વાદળી": "#1e88e5", "પીળો": "#fdd835",
    "કાળો": "#111111", "સફેદ": "#ffffff", "કેસરી": "#f2a03d", "જાંબલી": "#8e24aa",
    "ગુલાબી": "#ec407a", "ભૂરો": "#1f4e79", "આકાશી": "#4fc3f7", "ભૂખરો": "#9e9e9e"
  };

  function colourOf(name, line) {
    if (typeof name === "string") {
      if (name.charAt(0) === "#" && (name.length === 4 || name.length === 7)) return name;
      if (COLOURS[name]) return COLOURS[name];
    }
    throw new DarsheshRuntimeError(line, "'" + name + "' રંગ ઓળખાતો નથી.",
      "લાલ, લીલો, વાદળી, પીળો, કાળો, સફેદ, કેસરી, જાંબલી, ગુલાબી, ભૂરો, આકાશી, ભૂખરો કે #rrggbb વાપરો.");
  }

  function numOf(v, line, what) {
    if (typeof v !== "number") {
      throw new DarsheshRuntimeError(line, "'" + what + "' માટે સંખ્યા જોઈએ.");
    }
    return v;
  }

  function Canvas(w, h, shapes) {
    this.w = w;
    this.h = h;
    this.shapes = shapes;
  }

  Canvas.prototype.call = function (name, args, line) {
    var n = args.length;

    if (name === "લંબચોરસ") {
      need(args, 5, line, name);
      this.shapes.push({ "કિસ્મ": "rect", x: numOf(args[0], line, name), y: numOf(args[1], line, name),
                         w: numOf(args[2], line, name), h: numOf(args[3], line, name),
                         "રંગ": colourOf(args[4], line) });
      return null;
    }
    if (name === "વર્તુળ") {
      need(args, 4, line, name);
      this.shapes.push({ "કિસ્મ": "circle", x: numOf(args[0], line, name), y: numOf(args[1], line, name),
                         r: numOf(args[2], line, name), "રંગ": colourOf(args[3], line) });
      return null;
    }
    if (name === "રેખા") {
      need(args, 5, line, name);
      this.shapes.push({ "કિસ્મ": "line", x1: numOf(args[0], line, name), y1: numOf(args[1], line, name),
                         x2: numOf(args[2], line, name), y2: numOf(args[3], line, name),
                         "રંગ": colourOf(args[4], line) });
      return null;
    }
    if (name === "લખાણ") {
      if (n !== 4 && n !== 5) {
        throw new DarsheshRuntimeError(line, "'લખાણ' ને 4 કે 5 દલીલ જોઈએ.",
          "લખાણ(x, y, શબ્દ, રંગ) અથવા લખાણ(x, y, શબ્દ, રંગ, માપ).");
      }
      this.shapes.push({ "કિસ્મ": "text", x: numOf(args[0], line, name), y: numOf(args[1], line, name),
                         "શબ્દ": String(args[2]), "રંગ": colourOf(args[3], line),
                         "માપ": n === 5 ? numOf(args[4], line, name) : 16 });
      return null;
    }
    if (name === "ભરો") {
      need(args, 1, line, name);
      this.shapes.push({ "કિસ્મ": "bg", "રંગ": colourOf(args[0], line), w: this.w, h: this.h });
      return null;
    }
    if (name === "સાફકરો") {
      this.shapes.length = 0;
      return null;
    }
    if (name === "દેખાડો") {
      return null;
    }
    throw new DarsheshRuntimeError(line, "ચિત્રફલક પર '" + name + "' નામનું કામ નથી.",
      "લંબચોરસ, વર્તુળ, રેખા, લખાણ, ભરો, સાફકરો કે દેખાડો વાપરો.");
  };

  /* ---------- પાનું (વેબ UI) ---------- */

  var MAX_BLOCKS = 200, MAX_TEXT = 2000, MAX_ITEMS = 200, MAX_ROWS = 100, MAX_COLS = 20;
  var SAFE_SCHEMES = ["https://", "http://", "mailto:"];
  var PAGE_STYLE = "\n" + [
    "  body { margin: 0; padding: 24px; font-family: 'Noto Sans Gujarati', system-ui, sans-serif; " +
      "line-height: 1.6; color: #1a1a1a; background: #ffffff; }",
    "  main { max-width: 720px; margin: 0 auto; }",
    "  h1 { font-size: 1.9rem; margin: 0 0 16px; }",
    "  h2 { font-size: 1.3rem; margin: 24px 0 8px; }",
    "  p { margin: 0 0 12px; }",
    "  ul { margin: 0 0 12px; padding-left: 22px; }",
    "  table { border-collapse: collapse; margin: 0 0 12px; }",
    "  th, td { border: 1px solid #d0d0d0; padding: 6px 10px; text-align: left; }",
    "  th { background: #f4f4f4; }",
    "  a.button { display: inline-block; padding: 8px 16px; border-radius: 8px; " +
      "background: #1f4e79; color: #ffffff; text-decoration: none; }"
  ].join("\n") + "\n";

  function esc(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function pageText(v, line) {
    var s = show(v);
    if (Array.from(s).length > MAX_TEXT) {
      throw new DarsheshRuntimeError(line, "એક લખાણ 2000 અક્ષરથી લાંબું ન ચાલે.",
        "લખાણ ટૂંકું કરો કે ટુકડામાં વહેંચો.");
    }
    return s;
  }

  function pageLink(v, line) {
    var s = show(v);
    if (/[\\\n\r\t]/.test(s)) {
      /* બ્રાઉઝર \ ને / ગણે છે, એટલે "/\evil" એ "//evil" જેવું બની જાય */
      throw new DarsheshRuntimeError(line, "'" + s + "' લિંક સુરક્ષિત નથી.",
        "લિંકમાં \\ કે નવી લીટી ન ચાલે.");
    }
    for (var i = 0; i < SAFE_SCHEMES.length; i++) {
      if (s.indexOf(SAFE_SCHEMES[i]) === 0) return s;
    }
    if (s.charAt(0) === "#") return s;
    if (s.charAt(0) === "/" && s.charAt(1) !== "/") return s;
    throw new DarsheshRuntimeError(line, "'" + s + "' લિંક સુરક્ષિત નથી.",
      "લિંક https://, http://, mailto:, # કે / થી શરૂ થવી જોઈએ.");
  }

  function Page(data) {
    this.data = data;
  }

  Page.prototype.add = function (block, line) {
    if (this.data["બ્લોક"].length >= MAX_BLOCKS) {
      throw new DarsheshRuntimeError(line, "પાના પર 200 થી વધુ ભાગ ન ચાલે.",
        "ભાગ ઘટાડો કે બીજું પાનું બનાવો.");
    }
    this.data["બ્લોક"].push(block);
  };

  Page.prototype.call = function (name, args, line) {
    var n = args.length;

    if (name === "શીર્ષક") {
      if (n !== 1) throw new DarsheshRuntimeError(line, "'શીર્ષક' ને 1 દલીલ જોઈએ, પણ " + n + " મળી.");
      this.add({ "કિસ્મ": "h2", "શબ્દ": pageText(args[0], line) }, line);
      return null;
    }
    if (name === "લખાણ") {
      if (n !== 1) throw new DarsheshRuntimeError(line, "'લખાણ' ને 1 દલીલ જોઈએ, પણ " + n + " મળી.");
      this.add({ "કિસ્મ": "p", "શબ્દ": pageText(args[0], line) }, line);
      return null;
    }
    if (name === "યાદી") {
      if (n !== 1) {
        throw new DarsheshRuntimeError(line, "'યાદી' ને 1 દલીલ જોઈએ, પણ " + n + " મળી.",
          "યાદી([\"એક\", \"બે\"]).");
      }
      if (!Array.isArray(args[0])) {
        throw new DarsheshRuntimeError(line, "યાદી ને પહેલી દલીલ યાદી જોઈએ.",
          "યાદી([\"એક\", \"બે\"]).");
      }
      if (args[0].length > MAX_ITEMS) {
        throw new DarsheshRuntimeError(line, "યાદીમાં 200 થી વધુ વસ્તુ ન ચાલે.");
      }
      var items = [];
      for (var i = 0; i < args[0].length; i++) items.push(pageText(args[0][i], line));
      this.add({ "કિસ્મ": "list", "વસ્તુ": items }, line);
      return null;
    }
    if (name === "કોષ્ટક") {
      if (n !== 1) {
        throw new DarsheshRuntimeError(line, "'કોષ્ટક' ને 1 દલીલ જોઈએ, પણ " + n + " મળી.",
          "કોષ્ટક([[\"નામ\", \"ઉંમર\"], [\"દર્શન\", 20]]).");
      }
      var rows = args[0];
      if (!Array.isArray(rows) || !rows.length) {
        throw new DarsheshRuntimeError(line, "કોષ્ટક ને પંક્તિઓની યાદી જોઈએ.",
          "કોષ્ટક([[\"નામ\", \"ઉંમર\"], [\"દર્શન\", 20]]).");
      }
      if (rows.length > MAX_ROWS) {
        throw new DarsheshRuntimeError(line, "કોષ્ટકમાં 100 થી વધુ પંક્તિ ન ચાલે.");
      }
      var outRows = [];
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        if (!Array.isArray(row)) {
          throw new DarsheshRuntimeError(line, "કોષ્ટકની દરેક પંક્તિ યાદી હોવી જોઈએ.");
        }
        if (row.length > MAX_COLS) {
          throw new DarsheshRuntimeError(line, "એક પંક્તિમાં 20 થી વધુ ખાનું ન ચાલે.");
        }
        var cells = [];
        for (var c = 0; c < row.length; c++) cells.push(pageText(row[c], line));
        outRows.push(cells);
      }
      this.add({ "કિસ્મ": "table", "પંક્તિ": outRows }, line);
      return null;
    }
    if (name === "બટન") {
      if (n !== 2) {
        throw new DarsheshRuntimeError(line, "'બટન' ને 2 દલીલ જોઈએ, પણ " + n + " મળી.",
          "બટન(\"દબાવો\", \"https://...\").");
      }
      this.add({ "કિસ્મ": "link", "શબ્દ": pageText(args[0], line),
                 "લિંક": pageLink(args[1], line) }, line);
      return null;
    }
    if (name === "સાફકરો") {
      if (n) throw new DarsheshRuntimeError(line, "'સાફકરો' ને 0 દલીલ જોઈએ, પણ " + n + " મળી.");
      this.data["બ્લોક"].length = 0;
      return null;
    }
    if (name === "દેખાડો") {
      if (n) throw new DarsheshRuntimeError(line, "'દેખાડો' ને 0 દલીલ જોઈએ, પણ " + n + " મળી.");
      return null;
    }
    throw new DarsheshRuntimeError(line, "પાના પર '" + name + "' નામનું કામ નથી.",
      "શીર્ષક, લખાણ, યાદી, કોષ્ટક, બટન, સાફકરો કે દેખાડો વાપરો.");
  };

  function pageHTML(page) {
    var out = [
      "<!doctype html>",
      '<html lang="gu">',
      "<head>",
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      "<title>" + esc(page["શીર્ષક"]) + "</title>",
      "<style>" + PAGE_STYLE + "</style>",
      "</head>",
      "<body>",
      "<main>",
      "<h1>" + esc(page["શીર્ષક"]) + "</h1>"
    ];

    for (var i = 0; i < page["બ્લોક"].length; i++) {
      var b = page["બ્લોક"][i];
      var k = b["કિસ્મ"];
      if (k === "h2") {
        out.push("<h2>" + esc(b["શબ્દ"]) + "</h2>");
      } else if (k === "p") {
        out.push("<p>" + esc(b["શબ્દ"]) + "</p>");
      } else if (k === "list") {
        out.push("<ul>");
        for (var j = 0; j < b["વસ્તુ"].length; j++) out.push("  <li>" + esc(b["વસ્તુ"][j]) + "</li>");
        out.push("</ul>");
      } else if (k === "table") {
        var rows = b["પંક્તિ"];
        out.push("<table>");
        out.push("<thead>");
        var head = "  <tr>";
        for (var h = 0; h < rows[0].length; h++) head += "<th>" + esc(rows[0][h]) + "</th>";
        out.push(head + "</tr>");
        out.push("</thead>");
        if (rows.length > 1) {
          out.push("<tbody>");
          for (var r = 1; r < rows.length; r++) {
            var line = "  <tr>";
            for (var c = 0; c < rows[r].length; c++) line += "<td>" + esc(rows[r][c]) + "</td>";
            out.push(line + "</tr>");
          }
          out.push("</tbody>");
        }
        out.push("</table>");
      } else if (k === "link") {
        out.push('<a class="button" href="' + esc(b["લિંક"]) + '">' + esc(b["શબ્દ"]) + "</a>");
      }
    }

    out.push("</main>");
    out.push("</body>");
    out.push("</html>");
    return out.join("\n") + "\n";
  }

  /* ---------- ધ્વનિ ---------- */

  var NOTES = { "સા": 261.63, "રે": 293.66, "ગ": 329.63, "મ": 349.23,
                "પ": 392.00, "ધ": 440.00, "નિ": 493.88 };
  var MAX_TOTAL_SECONDS = 60;
  var MAX_NOTE_SECONDS = 10;

  function pitchOf(value, line) {
    if (typeof value === "string" && NOTES[value]) return NOTES[value];
    if (typeof value !== "number") {
      throw new DarsheshRuntimeError(line, "'સૂર' માટે સંખ્યા જોઈએ.");
    }
    if (value < 20 || value > 5000) {
      throw new DarsheshRuntimeError(line, "સૂર 20 થી 5000 Hz વચ્ચે જોઈએ.",
                                     "સા, રે, ગ, મ, પ, ધ, નિ કે સંખ્યા (Hz) વાપરો.");
    }
    return value;
  }

  function SoundBoard(notes) { this.notes = notes; }

  SoundBoard.prototype.total = function () {
    var t = 0;
    for (var i = 0; i < this.notes.length; i++) t += this.notes[i]["અવધિ"];
    return t;
  };

  SoundBoard.prototype.call = function (name, args, line) {
    var n = args.length;

    if (name === "સૂર") {
      if (n !== 2 && n !== 3) {
        throw new DarsheshRuntimeError(line, "'સૂર' ને 2 કે 3 દલીલ જોઈએ, પણ " + n + " મળી.",
                                       "દલીલોની સંખ્યા મેળવો.");
      }
      var hz = pitchOf(args[0], line);
      if (typeof args[1] !== "number") {
        throw new DarsheshRuntimeError(line, "'સૂર' માટે સંખ્યા જોઈએ.");
      }
      var dur = args[1];
      var vol = n === 3 ? args[2] : 0.6;
      if (dur <= 0 || dur > MAX_NOTE_SECONDS) {
        throw new DarsheshRuntimeError(line, "અવધિ 0 થી " + MAX_NOTE_SECONDS + " સેકન્ડ વચ્ચે જોઈએ.");
      }
      if (typeof vol !== "number" || vol < 0 || vol > 1) {
        throw new DarsheshRuntimeError(line, "કદ (volume) 0 થી 1 વચ્ચે જોઈએ.");
      }
      if (this.total() + dur > MAX_TOTAL_SECONDS) {
        throw new DarsheshRuntimeError(line, "આખું ધ્વનિ " + MAX_TOTAL_SECONDS + " સેકન્ડથી લાંબું ન ચાલે.");
      }
      this.notes.push({ "કિસ્મ": "note", "સ્વર": typeof args[0] === "string" ? args[0] : "",
                        "હર્ટ્ઝ": hz, "અવધિ": dur, "કદ": vol });
      return null;
    }

    if (name === "મૌન") {
      need(args, 1, line, name);
      var d = args[0];
      if (typeof d !== "number") throw new DarsheshRuntimeError(line, "'મૌન' માટે સંખ્યા જોઈએ.");
      if (d <= 0 || d > MAX_NOTE_SECONDS) {
        throw new DarsheshRuntimeError(line, "અવધિ 0 થી " + MAX_NOTE_SECONDS + " સેકન્ડ વચ્ચે જોઈએ.");
      }
      if (this.total() + d > MAX_TOTAL_SECONDS) {
        throw new DarsheshRuntimeError(line, "આખું ધ્વનિ " + MAX_TOTAL_SECONDS + " સેકન્ડથી લાંબું ન ચાલે.");
      }
      this.notes.push({ "કિસ્મ": "rest", "અવધિ": d });
      return null;
    }

    if (name === "સાફકરો") { this.notes.length = 0; return null; }
    if (name === "વગાડો") return null;

    throw new DarsheshRuntimeError(line, "ધ્વનિફલક પર '" + name + "' નામનું કામ નથી.",
                                   "સૂર, મૌન, સાફકરો કે વગાડો વાપરો.");
  };

  /* ---------- વર્ગ અને વસ્તુ ---------- */

  function ClassObj(name, methods, env) {
    this.name = name;
    this.methods = methods;
    this.env = env;
  }

  function Instance(cls) {
    this.cls = cls;
    this.fields = Object.create(null);
  }

  /* ---------- ફ્રેમ ---------- */

  function Frame(code, env, ctor) {
    this.code = code;
    this.ip = 0;
    this.env = env;
    this.stack = [];
    this.ctor = !!ctor;
  }

  function Closure(code, env) {
    this.code = code;
    this.env = env;
  }

  function iterableOf(v, line) {
    if (Array.isArray(v)) return v.slice();
    if (typeof v === "string") return Array.from(v);
    if (v && typeof v === "object") {
      var out = [];
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) out.push(v[k]);
      return out;
    }
    throw new DarsheshRuntimeError(line, "દરેક ... માટે યાદી કે શબ્દ જોઈએ.");
  }

  /* ---------- ચલાવો ---------- */

  function run(code, options) {
    var outLines = [];
    var printer = (options && options.print)
      ? options.print
      : function (s) { outLines.push(s); };

    var globals = new Env(null);
    for (var bname in BUILTINS) {
      if (Object.prototype.hasOwnProperty.call(BUILTINS, bname)) {
        globals.declare(bname, new Builtin(bname, BUILTINS[bname]));
      }
    }
    var vm = { printer: printer, shapes: [], canvasSize: null, sounds: [], page: null };

    var frames = [new Frame(code, globals)];
    var steps = 0;

    try {
      while (frames.length) {
        var f = frames[frames.length - 1];
        var ins = f.code.instrs;

        if (f.ip >= ins.length) {
          frames.pop();
          if (frames.length) frames[frames.length - 1].stack.push(null);
          continue;
        }

        var instr = ins[f.ip];
        var op = instr[0], arg = instr[1], line = instr[2];
        f.ip++;

        steps++;
        if (steps > MAX_STEPS) {
          throw new DarsheshRuntimeError(line, "પ્રોગ્રામ ઘણો લાંબો ચાલ્યો — અટકાવ્યો.",
                                         "લૂપ ક્યારે પૂરો થશે તે તપાસો.");
        }

        switch (op) {
          case "PUSH":
            f.stack.push(f.code.consts[arg]);
            break;

          case "LOAD":
            f.stack.push(f.env.get(f.code.names[arg], line));
            break;

          case "STORE":
            f.env.assign(f.code.names[arg], f.stack.pop());
            break;

          case "POP":
            f.stack.pop();
            break;

          case "BIN": {
            var right = f.stack.pop();
            var left = f.stack.pop();
            f.stack.push(binop(arg, left, right, line));
            break;
          }

          case "UN": {
            var v = f.stack.pop();
            if (arg === "-") {
              if (typeof v !== "number") {
                throw new DarsheshRuntimeError(line, "'-' માટે સંખ્યા જોઈએ.");
              }
              f.stack.push(-v);
            } else {
              f.stack.push(!truthy(v));
            }
            break;
          }

          case "BOOL":
            f.stack[f.stack.length - 1] = truthy(f.stack[f.stack.length - 1]);
            break;

          case "JMP":
            f.ip = arg;
            break;

          case "JMPF":
            if (!truthy(f.stack.pop())) f.ip = arg;
            break;

          case "JMPF_POP":
            if (!truthy(f.stack.pop())) f.ip = arg;
            break;

          case "JMPT_POP":
            if (truthy(f.stack.pop())) f.ip = arg;
            break;

          case "LIST": {
            var n = arg;
            var items = n ? f.stack.splice(f.stack.length - n, n) : [];
            f.stack.push(items);
            break;
          }

          case "MAP": {
            var count = arg;
            var raw = count ? f.stack.splice(f.stack.length - 2 * count, 2 * count) : [];
            var obj = Object.create(null);   /* __proto__ જેવી કી સલામત રહે */
            for (var i = 0; i < raw.length; i += 2) obj[String(raw[i])] = raw[i + 1];
            f.stack.push(obj);
            break;
          }

          case "ITER": {
            var iv = f.stack.pop();
            f.stack.push({ __iter: iterableOf(iv, line), i: 0 });
            break;
          }

          case "NEXT": {
            var it = f.stack[f.stack.length - 1];
            if (it.i >= it.__iter.length) {
              f.stack.pop();
              f.ip = arg;
            } else {
              f.stack.push(it.__iter[it.i]);
              it.i++;
            }
            break;
          }

          case "MAKE_FUNC":
            f.stack.push(new Closure(f.code.consts[arg], f.env));
            break;

          case "MAKE_CLASS": {
            var spec = f.code.consts[arg];
            f.stack.push(new ClassObj(spec.name, spec.methods, f.env));
            break;
          }

          case "NEW": {
            var argc2 = arg;
            var ctorArgs = argc2 ? f.stack.splice(f.stack.length - argc2, argc2) : [];
            var cls = f.stack.pop();
            if (!(cls instanceof ClassObj)) {
              throw new DarsheshRuntimeError(line, "'નવો' પછી વર્ગનું નામ જોઈએ.");
            }
            var inst = new Instance(cls);
            f.stack.push(inst);
            var ctor = cls.methods["બનાવો"];
            if (ctor) {
              if (ctorArgs.length !== ctor.params.length) {
                throw new DarsheshRuntimeError(
                  line,
                  "'" + cls.name + "' ના બનાવો ને " + ctor.params.length + " દલીલ જોઈએ, પણ " + ctorArgs.length + " મળી.",
                  "દલીલોની સંખ્યા મેળવો.");
              }
              if (frames.length >= MAX_CALL_DEPTH) {
                throw new DarsheshRuntimeError(line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                               "કામ પોતાને બોલાવે છે? તે તપાસો.");
              }
              var cenv = new Env(cls.env);
              cenv.declare("સ્વ", inst);
              for (var cp = 0; cp < ctor.params.length; cp++) cenv.declare(ctor.params[cp], ctorArgs[cp]);
              frames.push(new Frame(ctor, cenv, true));
            }
            break;
          }

          case "GET": {
            var gname = f.code.consts[arg];
            var gobj = f.stack.pop();
            if (gobj instanceof Canvas) {
              throw new DarsheshRuntimeError(line, "ચિત્રફલક પર '" + gname + "' એ કામ છે — કૌંસ સાથે બોલાવો.");
            }
            if (gobj instanceof Page) {
              throw new DarsheshRuntimeError(line, "પાના પર '" + gname + "' એ કામ છે — કૌંસ સાથે બોલાવો.");
            }
            if (gobj instanceof SoundBoard) {
              throw new DarsheshRuntimeError(line, "ધ્વનિફલક પર '" + gname + "' એ કામ છે — કૌંસ સાથે બોલાવો.");
            }
            if (!(gobj instanceof Instance)) {
              throw new DarsheshRuntimeError(line, "'.' ફક્ત વસ્તુ (object) પર ચાલે.");
            }
            if (gname in gobj.fields) {
              f.stack.push(gobj.fields[gname]);
            } else if (gobj.cls.methods[gname]) {
              throw new DarsheshRuntimeError(line, "'" + gname + "' એ કામ છે — કૌંસ સાથે બોલાવો: વસ્તુ." + gname + "()");
            } else {
              throw new DarsheshRuntimeError(line, "'" + gobj.cls.name + "' માં '" + gname + "' નથી.");
            }
            break;
          }

          case "SET": {
            var sname = f.code.consts[arg];
            var svalue = f.stack.pop();
            var sobj = f.stack.pop();
            if (!(sobj instanceof Instance)) {
              throw new DarsheshRuntimeError(line, "'.' થી ફક્ત વસ્તુમાં કિંમત મુકાય.");
            }
            sobj.fields[sname] = svalue;
            break;
          }

          case "CALL_METHOD": {
            var mname = f.code.consts[arg[0]];
            var margc = arg[1];
            var margs = margc ? f.stack.splice(f.stack.length - margc, margc) : [];
            var mobj = f.stack.pop();
            if (mobj instanceof Canvas) {
              f.stack.push(mobj.call(mname, margs, line));
              break;
            }
            if (mobj instanceof Page) {
              f.stack.push(mobj.call(mname, margs, line));
              break;
            }
            if (mobj instanceof SoundBoard) {
              f.stack.push(mobj.call(mname, margs, line));
              break;
            }
            if (!(mobj instanceof Instance)) {
              throw new DarsheshRuntimeError(line, "આ પ્રકારની વસ્તુ પર કામ ન ચાલે.");
            }
            var meth = mobj.cls.methods[mname];
            if (!meth) {
              throw new DarsheshRuntimeError(line, "'" + mobj.cls.name + "' માં '" + mname + "' નામનું કામ નથી.");
            }
            if (margs.length !== meth.params.length) {
              throw new DarsheshRuntimeError(line,
                "'" + mname + "' ને " + meth.params.length + " દલીલ જોઈએ, પણ " + margs.length + " મળી.",
                "દલીલોની સંખ્યા મેળવો.");
            }
            if (frames.length >= MAX_CALL_DEPTH) {
              throw new DarsheshRuntimeError(line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                             "કામ પોતાને બોલાવે છે? તે તપાસો.");
            }
            var menv = new Env(mobj.cls.env);
            menv.declare("સ્વ", mobj);
            for (var mp = 0; mp < meth.params.length; mp++) menv.declare(meth.params[mp], margs[mp]);
            frames.push(new Frame(meth, menv));
            break;
          }

          case "CALL": {
            var nameIdx = arg[0], argc = arg[1];
            var name = f.code.names[nameIdx];
            var fn = f.env.get(name, line);
            var args = argc ? f.stack.splice(f.stack.length - argc, argc) : [];

            if (fn instanceof Builtin) {
              f.stack.push(fn.fn(vm, args, line));
            } else if (fn instanceof Closure) {
              if (args.length !== fn.code.params.length) {
                throw new DarsheshRuntimeError(
                  line,
                  "'" + name + "' ને " + fn.code.params.length + " દલીલ જોઈએ, પણ " + args.length + " મળી.",
                  "દલીલોની સંખ્યા મેળવો.");
              }
              if (frames.length >= MAX_CALL_DEPTH) {
                throw new DarsheshRuntimeError(line, "કામ ઘણું ઊંડું ગયું — અટકાવ્યું.",
                                               "કામ પોતાને બોલાવે છે? તે તપાસો.");
              }
              var inner = new Env(fn.env);
              for (var p = 0; p < fn.code.params.length; p++) {
                inner.declare(fn.code.params[p], args[p]);
              }
              frames.push(new Frame(fn.code, inner));
            } else {
              throw new DarsheshRuntimeError(line, "'" + name + "' કામ (function) નથી.");
            }
            break;
          }

          case "RET": {
            var rv = f.stack.length ? f.stack.pop() : null;
            frames.pop();
            if (frames.length && !f.ctor) frames[frames.length - 1].stack.push(rv);
            break;
          }

          case "HALT":
            frames.length = 0;
            break;

          default:
            throw new DarsheshRuntimeError(line, "અજાણ્યો સૂચન: " + op);
        }
      }
    } catch (e) {
      if (e instanceof DarsheshRuntimeError) {
        return {
          lines: outLines,
          runtimeError: { line: e.line, message: e.message, hint: e.hint },
          shapes: vm.shapes,
          canvasSize: vm.canvasSize,
          sounds: vm.sounds,
          page: vm.page,
          pageHTML: vm.page ? pageHTML(vm.page) : null
        };
      }
      throw e;
    }

    return { lines: outLines, runtimeError: null, shapes: vm.shapes,
             canvasSize: vm.canvasSize, sounds: vm.sounds,
             page: vm.page, pageHTML: vm.page ? pageHTML(vm.page) : null };
  }

  return { run: run, MAX_STEPS: MAX_STEPS, MAX_CALL_DEPTH: MAX_CALL_DEPTH };
})();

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
