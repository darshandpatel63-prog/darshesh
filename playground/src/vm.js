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
    if (v instanceof Sound) return "<ધ્વનિ>";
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
      if (v instanceof Canvas || v instanceof Sound) {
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
    "ચિત્રફલક": function (vm, args, line) {
      need(args, 2, line, "ચિત્રફલક");
      var w = numOf(args[0], line, "ચિત્રફલક");
      var h = numOf(args[1], line, "ચિત્રફલક");
      if (w <= 0 || h <= 0 || w > 4000 || h > 4000) {
        throw new DarsheshRuntimeError(line, "ચિત્રફલકનું માપ 1 થી 4000 વચ્ચે જોઈએ.");
      }
      vm.canvasSize = { w: w, h: h };
      return new Canvas(w, h, vm.shapes);
    },
    "ધ્વનિ": function (vm, args, line) {
      need(args, 0, line, "ધ્વનિ");
      return new Sound(vm.sounds);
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
    throw new DarsheshRuntimeError(line, "'" + show(name) + "' રંગ ઓળખાતો નથી.",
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
                         "શબ્દ": show(args[2]), "રંગ": colourOf(args[3], line),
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

  /* ---------- ધ્વનિ ---------- */

  var SARGAM = {
    "સા": 261.63, "રે": 293.66, "ગ": 329.63, "મ": 349.23,
    "પ": 392.0, "ધ": 440.0, "ની": 493.88
  };
  var MIN_HZ = 20, MAX_HZ = 8000, MIN_SEC = 0.02, MAX_SEC = 10, MAX_TOTAL = 120, DEFAULT_SEC = 0.4;

  function noteHz(name, line) {
    if (typeof name === "number") {
      if (!(name >= MIN_HZ && name <= MAX_HZ)) {
        throw new DarsheshRuntimeError(line, "આવર્તન 20 થી 8000 Hz વચ્ચે જોઈએ.", "સાદો સૂર: 440 (ધ).");
      }
      return name;
    }
    if (typeof name === "string") {
      var text = name.trim();
      var octave = 0;
      while (text.length && (text.charAt(text.length - 1) === "+" || text.charAt(text.length - 1) === "-")) {
        octave += text.charAt(text.length - 1) === "+" ? 1 : -1;
        text = text.slice(0, -1).trim();
      }
      if (Object.prototype.hasOwnProperty.call(SARGAM, text)) {
        return SARGAM[text] * Math.pow(2, octave);
      }
    }
    throw new DarsheshRuntimeError(line, "'" + show(name) + "' સૂર ઓળખાતો નથી.",
      "સા, રે, ગ, મ, પ, ધ, ની વાપરો — ઊંચો સૂર 'સા+', નીચો 'સા-', કે પછી Hz માં સંખ્યા.");
  }

  function secondsOf(v, line, what) {
    if (typeof v !== "number" || !isFinite(v)) {
      throw new DarsheshRuntimeError(line, "'" + what + "' માટે સંખ્યા જોઈએ.");
    }
    if (!(v >= MIN_SEC && v <= MAX_SEC)) {
      throw new DarsheshRuntimeError(line, "લંબાઈ 0.02 થી 10 સેકન્ડ વચ્ચે જોઈએ.",
        "ટૂંકો સૂર: 0.2, લાંબો સૂર: 1.0 — એવું લખો.");
    }
    return Math.floor(v * 1000 + 0.5) / 1000;
  }

  function Sound(events) {
    this.events = events;
  }

  Sound.prototype.total = function () {
    var t = 0;
    for (var i = 0; i < this.events.length; i++) t += this.events[i]["સેકન્ડ"];
    return Math.floor(t * 1000 + 0.5) / 1000;
  };

  Sound.prototype.add = function (ev, line) {
    if (this.total() + ev["સેકન્ડ"] > MAX_TOTAL) {
      throw new DarsheshRuntimeError(line, "આખો ટ્રેક 120 સેકન્ડથી લાંબો થઈ જાય છે.",
        "સૂર ટૂંકા કરો કે થોડા સૂર કાઢી નાખો.");
    }
    this.events.push(ev);
  };

  Sound.prototype.call = function (name, args, line) {
    var n = args.length;

    if (name === "સૂર") {
      if (n !== 1 && n !== 2) {
        throw new DarsheshRuntimeError(line, "'સૂર' ને 1 કે 2 દલીલ જોઈએ, પણ " + n + " મળી.",
          "સૂર(નામ) અથવા સૂર(નામ, લંબાઈ).");
      }
      var len = n === 2 ? secondsOf(args[1], line, "સૂર") : DEFAULT_SEC;
      if (Array.isArray(args[0])) {
        if (!args[0].length) {
          throw new DarsheshRuntimeError(line, "ખાલી યાદીમાં સૂર નથી.", "ઓછામાં ઓછો એક સૂર આપો.");
        }
        for (var i = 0; i < args[0].length; i++) {
          this.add({ "કિસ્મ": "note", "આવર્તન": noteHz(args[0][i], line), "સેકન્ડ": len }, line);
        }
      } else {
        this.add({ "કિસ્મ": "note", "આવર્તન": noteHz(args[0], line), "સેકન્ડ": len }, line);
      }
      return null;
    }

    if (name === "મૌન") {
      if (n !== 1) {
        throw new DarsheshRuntimeError(line, "'મૌન' ને 1 દલીલ જોઈએ, પણ " + n + " મળી.", "મૌન(લંબાઈ).");
      }
      this.add({ "કિસ્મ": "rest", "સેકન્ડ": secondsOf(args[0], line, "મૌન") }, line);
      return null;
    }

    if (name === "વગાડો") {
      if (n) throw new DarsheshRuntimeError(line, "'વગાડો' ને 0 દલીલ જોઈએ, પણ " + n + " મળી.");
      return null;
    }

    if (name === "સાફકરો") {
      if (n) throw new DarsheshRuntimeError(line, "'સાફકરો' ને 0 દલીલ જોઈએ, પણ " + n + " મળી.");
      this.events.length = 0;
      return null;
    }

    if (name === "સમય") {
      if (n) throw new DarsheshRuntimeError(line, "'સમય' ને 0 દલીલ જોઈએ, પણ " + n + " મળી.");
      return this.total();
    }

    throw new DarsheshRuntimeError(line, "ધ્વનિ પર '" + name + "' નામનું કામ નથી.",
      "સૂર, મૌન, વગાડો, સાફકરો કે સમય વાપરો.");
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
    var vm = { printer: printer, shapes: [], canvasSize: null, sounds: [] };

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
            if (gobj instanceof Sound) {
              throw new DarsheshRuntimeError(line, "ધ્વનિ પર '" + gname + "' એ કામ છે — કૌંસ સાથે બોલાવો.");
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
            if (mobj instanceof Canvas || mobj instanceof Sound) {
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
          sounds: vm.sounds
        };
      }
      throw e;
    }

    return { lines: outLines, runtimeError: null, shapes: vm.shapes, canvasSize: vm.canvasSize, sounds: vm.sounds };
  }

  return { run: run, MAX_STEPS: MAX_STEPS, MAX_CALL_DEPTH: MAX_CALL_DEPTH };
})();
