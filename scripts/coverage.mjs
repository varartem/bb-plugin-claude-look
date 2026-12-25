/**
 * Runs the tests in the browsers and lists what they never touched: functions of the
 * plugin and rules of its styles. npm run test:coverage
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dir = process.env.CL_COVERAGE ?? mkdtempSync(join(tmpdir(), "claude-look-coverage-"));
if (!process.env.CL_COVERAGE) {
  spawnSync(join(root, "node_modules/.bin/playwright"), ["test", ...process.argv.slice(2)], { cwd: root, stdio: "inherit", env: { ...process.env, CL_COVERAGE: dir } });
}

const functions = new Map();
const rules = new Map();
for (const file of readdirSync(dir)) {
  const report = JSON.parse(readFileSync(join(dir, file), "utf8"));
  for (const [selector, isUsed] of report.rules) rules.set(selector, rules.get(selector) || isUsed);
  for (const { source, functions: list } of report.scripts) {
    for (const { functionName, ranges } of list) {
      const [{ startOffset, endOffset, count }] = ranges;
      const key = `${startOffset}-${endOffset}`;
      const known = functions.get(key) ?? { name: functionName, source, startOffset, endOffset, count: 0 };
      known.count += count;
      functions.set(key, known);
    }
  }
}

const missed = [...functions.values()].filter(({ count }) => count === 0);
console.log(`\nFunctions (in Chrome): ${functions.size - missed.length} of ${functions.size} ran`);
for (const { name, source, startOffset, endOffset } of missed) console.log(`  ${name || "(no name)"}: ${source.slice(startOffset, Math.min(endOffset, startOffset + 110)).replace(/\s+/g, " ")}`);

// Icons are rules as well, one for each; test/unit/theme.test.ts looks after them.
const own = [...rules].filter(([selector]) => !/^svg|bb-plugin-scope/.test(selector));
const idle = own.filter(([, isUsed]) => !isUsed);
console.log(`\nRules of the look: ${own.length - idle.length} of ${own.length} matched something at the end of a test`);
for (const [selector] of idle) console.log(`  ${selector.replace(/\s+/g, " ").slice(0, 220)}`);
if (!process.env.CL_COVERAGE) rmSync(dir, { recursive: true, force: true });
