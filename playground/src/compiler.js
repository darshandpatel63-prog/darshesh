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
