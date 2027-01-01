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
