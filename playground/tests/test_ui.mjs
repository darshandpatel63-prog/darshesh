// app.js ની ચકાસણી — સાદો DOM નકલ (કોઈ પેકેજ વગર), Node થી ચાલે છે.
// usage: node playground/tests/test_ui.mjs
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

/* ---------- નાનો DOM નકલ ---------- */

function El(id) {
  return {
    id: id || "",
    value: "",
    textContent: "",
    className: "",
    disabled: false,
    scrollTop: 0,
    children: [],
    listeners: {},
    get firstChild() { return this.children[0] || null; },
    appendChild(child) {
      if (child && child.children && child.isFragment) {
        for (const c of child.children) this.children.push(c);
      } else {
        this.children.push(child);
      }
      return child;
    },
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
      return child;
    },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    fire(type, ev = {}) { for (const fn of this.listeners[type] || []) fn(ev); },
  };
}

function makeContext() {
  const ids = {};
  for (const id of ["editor", "gutter", "btn-run", "btn-check", "btn-reread",
                    "example-select", "output", "errors", "status", "canvas",
                    "page-view"]) {
    ids[id] = El(id);
  }
  const document = {
    getElementById: (id) => ids[id] || null,
    createElement: () => El(),
    createDocumentFragment: () => Object.assign(El(), { isFragment: true }),
  };
  const ctx = createContext({ console, document, window: { addEventListener() {} } });
  return { ctx, ids };
}

function load(ctx, file) {
  runInContext(readFileSync(join(root, file), "utf8"), ctx, { filename: file });
}

/* ---------- ટેસ્ટ ---------- */

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log("PASS  " + name);
  else { failed++; console.log("FAIL  " + name + "\n        " + detail); }
}

const { ctx, ids } = makeContext();
load(ctx, "darshesh-core.js");
load(ctx, "examples.js");
load(ctx, "app.js");

check("ઉદાહરણની યાદી ભરાઈ", ids["example-select"].children.length === 7,
      "options: " + ids["example-select"].children.length);
check("પહેલું ઉદાહરણ એડિટરમાં આવ્યું", ids.editor.value.includes("નમસ્તે દુનિયા"),
      JSON.stringify(ids.editor.value.slice(0, 40)));
check("ગટરમાં લીટી નંબર છે", ids.gutter.textContent.split("\n").length === ids.editor.value.split("\n").length,
      "gutter lines: " + ids.gutter.textContent.split("\n").length);

/* ચલાવો */
ids["btn-run"].fire("click");
check("ચલાવો — આઉટપુટ", ids.output.textContent === "નમસ્તે દુનિયા\nનમસ્તે, દર્શન",
      JSON.stringify(ids.output.textContent));
check("ચલાવો — ભૂલ નથી", ids.errors.textContent === "",
      JSON.stringify(ids.errors.textContent));

/* ભૂલવાળું ઉદાહરણ — નામથી શોધો, ક્રમાંક બદલાય તો પણ ચાલે */
const errIdx = ctx.DarsheshExamples.findIndex((e) => e.name === "ભૂલ");
ids["example-select"].value = String(errIdx);
ids["example-select"].fire("change");
ids["btn-check"].fire("click");
const errText = collectText(ids.errors);
check("ચકાસો — ભૂલ દેખાય", errText.includes("ભૂલ 1/2") && errText.includes("લીટી"),
      JSON.stringify(errText.slice(0, 120)));

/* ફરી વાંચો */
ids["btn-reread"].fire("click");
check("ફરી વાંચો — કેશમાંથી", ids.status.textContent.includes("આખું ફરી વંચાયું"),
      JSON.stringify(ids.status.textContent));

/* ચલાવો પર runtime ભૂલ */
ids.editor.value = "લખો(1 / 0)";
ids["btn-run"].fire("click");
check("runtime ભૂલ દેખાય", collectText(ids.errors).includes("શૂન્યથી ભાગ ન થાય"),
      JSON.stringify(collectText(ids.errors).slice(0, 100)));

/* પાનું — HTML sandboxed iframe માં જાય */
const pageIdx = ctx.DarsheshExamples.findIndex((e) => e.name === "પાનું");
ids["example-select"].value = String(pageIdx);
ids["example-select"].fire("change");
ids["btn-run"].fire("click");
const pageHtml = ids["page-view"].srcdoc || "";
check("પાનું — HTML બન્યું", pageHtml.includes("<h1>") && pageHtml.includes("<table>") &&
      pageHtml.includes('<a class="button"'), JSON.stringify(pageHtml.slice(0, 120)));
check("પાનું — કોઈ ભૂલ નથી", collectText(ids.errors) === "",
      JSON.stringify(collectText(ids.errors).slice(0, 120)));

/* ભૂલવાળું પ્રોગ્રામ પછી પાનું સાફ થાય */
ids.editor.value = "લખો(1 / 0)";
ids["btn-run"].fire("click");
check("runtime ભૂલ પછી પાનું ખાલી", (ids["page-view"].srcdoc || "") === "",
      JSON.stringify(ids["page-view"].srcdoc));

/* Ctrl+Enter */
let prevented = false;
ids.editor.fire("keydown", { ctrlKey: true, key: "Enter", preventDefault() { prevented = true; } });
check("Ctrl+Enter ચલાવે છે", prevented, "keydown handler did not run");

function collectText(node) {
  let out = node.textContent || "";
  for (const c of node.children || []) out += collectText(c);
  return out;
}

console.log(failed === 0 ? "\nબધું પાસ" : `\n${failed} કેસ ફેલ`);
process.exit(failed ? 1 : 0);
