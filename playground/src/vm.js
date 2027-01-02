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
