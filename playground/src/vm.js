/* દર્શેશ બાઇટકોડ યંત્ર (JavaScript) — નાનું સ્ટેક યંત્ર.
   Port of darshesh/vm.py + darshesh/ops.py */
var DarsheshVM = (function () {
  "use strict";

  var MAX_STEPS = 2000000;
  var MAX_CALL_DEPTH = 80;
  var PRINT = { print: true };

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
    if (typeof v === "object") {
      var ps = [];
      for (var k in v) {
        if (Object.prototype.hasOwnProperty.call(v, k)) ps.push(k + ": " + show(v[k], depth + 1));
      }
      return "{" + ps.join(", ") + "}";
    }
    return String(v);
  }

  /* ---------- ફ્રેમ ---------- */

  function Frame(code, env) {
    this.code = code;
    this.ip = 0;
    this.env = env;
    this.stack = [];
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
    globals.declare("લખો", PRINT);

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

          case "CALL": {
            var nameIdx = arg[0], argc = arg[1];
            var name = f.code.names[nameIdx];
            var fn = f.env.get(name, line);
            var args = argc ? f.stack.splice(f.stack.length - argc, argc) : [];

            if (fn === PRINT) {
              var parts = [];
              for (var a = 0; a < args.length; a++) parts.push(show(args[a]));
              printer(parts.join(" "));
              f.stack.push(null);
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
            if (frames.length) frames[frames.length - 1].stack.push(rv);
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
          runtimeError: { line: e.line, message: e.message, hint: e.hint }
        };
      }
      throw e;
    }

    return { lines: outLines, runtimeError: null };
  }

  return { run: run, MAX_STEPS: MAX_STEPS, MAX_CALL_DEPTH: MAX_CALL_DEPTH };
})();
