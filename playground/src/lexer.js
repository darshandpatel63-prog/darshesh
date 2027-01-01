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
