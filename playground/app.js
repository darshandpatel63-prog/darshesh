/* દર્શેશ પ્લેબૉક્સ — બટન અને પેનલનું કામ. */
(function () {
  "use strict";

  var editor = document.getElementById("editor");
  var gutter = document.getElementById("gutter");
  var btnRun = document.getElementById("btn-run");
  var btnCheck = document.getElementById("btn-check");
  var btnReread = document.getElementById("btn-reread");
  var exampleSelect = document.getElementById("example-select");
  var outputBox = document.getElementById("output");
  var canvas = document.getElementById("canvas");
  var pageView = document.getElementById("page-view");
  var errorBox = document.getElementById("errors");
  var statusBox = document.getElementById("status");

  if (!editor || !outputBox || !errorBox) return;

  var engineReady = (typeof Darshesh !== "undefined" && Darshesh && typeof Darshesh.run === "function");

  /* ---------- નાના મદદગાર ---------- */

  function setStatus(text) { statusBox.textContent = text || ""; }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function lineCount(text) { return text.split("\n").length; }

  function drawGutter() {
    var n = lineCount(editor.value);
    var parts = [];
    for (var i = 1; i <= n; i++) parts.push(i);
    gutter.textContent = parts.join("\n");
    gutter.scrollTop = editor.scrollTop;
  }

  function drawShapes(shapes, size) {
    if (!canvas || typeof canvas.getContext !== "function") return;
    var g = canvas.getContext("2d");
    if (!g) return;

    var w = (size && size.w) || 400;
    var h = (size && size.h) || 300;
    canvas.width = w;
    canvas.height = h;
    g.clearRect(0, 0, w, h);

    for (var i = 0; i < (shapes || []).length; i++) {
      var s = shapes[i];
      if (s["કિસ્મ"] === "bg") {
        g.fillStyle = s["રંગ"];
        g.fillRect(0, 0, s.w, s.h);
      } else if (s["કિસ્મ"] === "rect") {
        g.fillStyle = s["રંગ"];
        g.fillRect(s.x, s.y, s.w, s.h);
      } else if (s["કિસ્મ"] === "circle") {
        g.fillStyle = s["રંગ"];
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        g.fill();
      } else if (s["કિસ્મ"] === "line") {
        g.strokeStyle = s["રંગ"];
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(s.x1, s.y1);
        g.lineTo(s.x2, s.y2);
        g.stroke();
      } else if (s["કિસ્મ"] === "text") {
        g.fillStyle = s["રંગ"];
        g.font = (s["માપ"] || 16) + "px 'Noto Sans Gujarati', sans-serif";
        g.fillText(s["શબ્દ"], s.x, s.y);
      }
    }
  }

  function playSounds(sounds) {
    if (!sounds || !sounds.length) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      var ac = new AC();
      var t = ac.currentTime;
      for (var i = 0; i < sounds.length; i++) {
        var s = sounds[i];
        if (s["કિસ્મ"] === "note") {
          var osc = ac.createOscillator();
          var gain = ac.createGain();
          osc.frequency.value = s["હર્ટ્ઝ"];
          gain.gain.value = (s["કદ"] || 0.6) * 0.2;
          osc.connect(gain);
          gain.connect(ac.destination);
          osc.start(t);
          osc.stop(t + s["અવધિ"]);
        }
        t += s["અવધિ"];
      }
    } catch (e) { /* ધ્વનિ ન ચાલે તો ચૂપ રહો */ }
  }

  /* પાનું — sandboxed iframe માં દેખાડો (કોઈ script ચાલતી નથી). */
  function showPage(html) {
    if (!pageView) return;
    pageView.srcdoc = html || "";
  }

  function showOutput(lines) {
    clear(outputBox);
    if (!lines || !lines.length) return;
    outputBox.textContent = lines.join("\n");
  }

  function errorBlock(errors, source) {
    var srcLines = source.split("\n");
    var frag = document.createDocumentFragment();

    for (var i = 0; i < errors.length; i++) {
      var e = errors[i];
      var head = document.createElement("div");
      head.className = "err-head";
      head.textContent = "ભૂલ " + (i + 1) + "/" + errors.length +
        " (લીટી " + e.line + "): " + e.message;
      frag.appendChild(head);

      if (e.line >= 1 && e.line <= srcLines.length) {
        var code = document.createElement("div");
        code.className = "err-code";
        code.textContent = "  " + e.line + " | " + srcLines[e.line - 1];
        frag.appendChild(code);
      }

      if (e.hint) {
        var hint = document.createElement("div");
        hint.className = "err-hint";
        hint.textContent = "      સૂચન: " + e.hint;
        frag.appendChild(hint);
      }
    }
    return frag;
  }

  function showErrors(errors, source) {
    clear(errorBox);
    if (!errors || !errors.length) return;
    errorBox.appendChild(errorBlock(errors, source));
  }

  /* ---------- બટનનું કામ ---------- */

  function doRun() {
    if (!engineReady) return;
    var source = editor.value;
    var res;
    try {
      res = Darshesh.run(source);
    } catch (err) {
      showOutput([]);
      drawShapes([], null);
      showPage(null);
      showErrors([], source);
      setStatus("અણધારી ભૂલ: " + (err && err.message ? err.message : String(err)));
      return;
    }

    if (res.errors && res.errors.length) {
      showOutput([]);
      drawShapes([], null);
      showPage(null);
      showErrors(res.errors, source);
      setStatus(res.errors.length + " ભૂલ મળી — પહેલા એ સુધારો.");
      return;
    }

    if (res.runtimeError) {
      showOutput(res.output || []);
      drawShapes(res.shapes, res.canvasSize);
      showPage(res.pageHTML);
      showErrors([res.runtimeError], source);
      setStatus("ચાલતી વખતે ભૂલ મળી (લીટી " + res.runtimeError.line + ").");
      return;
    }

    showErrors([], source);
    showOutput(res.output || []);
    drawShapes(res.shapes, res.canvasSize);
    showPage(res.pageHTML);
    playSounds(res.sounds);
    setStatus("ચાલ્યું — " + (res.output ? res.output.length : 0) + " લીટી છાપાઈ.");
  }

  function doCheck() {
    if (!engineReady) return;
    var source = editor.value;
    var res = Darshesh.check(source);

    if (res.ok) {
      showErrors([], source);
      setStatus(res.reRead.length + " લીટી વંચાઈ, " + res.reused + " લીટી કેશમાંથી આવી. બધું બરાબર છે.");
    } else {
      showErrors(res.errors, source);
      setStatus(res.errors.length + " ભૂલ મળી · " + res.reRead.length + " લીટી વંચાઈ, " +
                res.reused + " લીટી કેશમાંથી આવી.");
    }
  }

  function doReread() {
    if (!engineReady) return;
    var source = editor.value;
    Darshesh.check(source);                 /* પહેલી વાર — કેશ ભરાય */
    var res = Darshesh.check(source);       /* બીજી વાર — બધું કેશમાંથી */
    showErrors(res.ok ? [] : res.errors, source);
    setStatus("આખું ફરી વંચાયું — " + res.reRead.length + " લીટી વંચાઈ, " +
              res.reused + " લીટી કેશમાંથી આવી.");
  }

  /* ---------- ઉદાહરણ ---------- */

  function fillExamples() {
    var list = (typeof DarsheshExamples !== "undefined" && DarsheshExamples) ? DarsheshExamples : [];
    clear(exampleSelect);
    for (var i = 0; i < list.length; i++) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = list[i].name;
      exampleSelect.appendChild(opt);
    }
    if (list.length) {
      editor.value = list[0].code;
      exampleSelect.value = "0";
      drawGutter();
    }
  }

  /* ---------- જોડાણ ---------- */

  editor.addEventListener("input", drawGutter);
  editor.addEventListener("scroll", function () { gutter.scrollTop = editor.scrollTop; });
  window.addEventListener("resize", drawGutter);

  editor.addEventListener("keydown", function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      ev.preventDefault();
      doRun();
    }
  });

  exampleSelect.addEventListener("change", function () {
    var list = (typeof DarsheshExamples !== "undefined" && DarsheshExamples) ? DarsheshExamples : [];
    var picked = list[Number(exampleSelect.value)];
    if (picked) {
      editor.value = picked.code;
      drawGutter();
      showOutput([]);
      drawShapes([], null);
      showPage(null);
      showErrors([], "");
      setStatus("");
    }
  });

  btnRun.addEventListener("click", doRun);
  btnCheck.addEventListener("click", doCheck);
  btnReread.addEventListener("click", doReread);

  if (!engineReady) {
    setStatus("darshesh-core.js મળી નથી — પેજ સાથે એ જ ફોલ્ડરમાં ફાઇલ હોવી જોઈએ.");
    btnRun.disabled = true;
    btnCheck.disabled = true;
    btnReread.disabled = true;
  }

  fillExamples();
  drawGutter();
  setStatus(engineReady ? "તૈયાર છે — ચલાવો દબાવો." : "");
})();
