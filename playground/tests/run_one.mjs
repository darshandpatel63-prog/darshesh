// એક ફાઇલ ચલાવીને JSON માં પરિણામ છાપે છે — parity.py આને વાપરે છે.
// usage: node playground/tests/run_one.mjs <file.દર્શ>
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const corePath = join(here, "..", "darshesh-core.js");

let source;
try {
  source = readFileSync(corePath, "utf8");
} catch {
  console.error("darshesh-core.js મળી નથી: " + corePath);
  process.exit(2);
}

const ctx = createContext({ console });
runInContext(source, ctx, { filename: "darshesh-core.js" });
const Darshesh = ctx.Darshesh;

const file = process.argv[2];
if (!file) {
  console.error("usage: node run_one.mjs <file.દર્શ>");
  process.exit(2);
}

const code = readFileSync(file, "utf8");
const result = Darshesh.run(code);
process.stdout.write(JSON.stringify({
  output: result.output ?? [],
  errors: (result.errors ?? []).map((e) => ({ line: e.line, message: e.message })),
  runtimeError: result.runtimeError
    ? { line: result.runtimeError.line, message: result.runtimeError.message }
    : null,
  shapes: result.shapes ?? [],
  sounds: result.sounds ?? [],
  page: result.pageHTML ?? null,
}));
