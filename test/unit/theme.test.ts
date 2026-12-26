import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import postcss, { type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const theme = read("themes/claude.css");
const app = read("app.css");
const sources = (readdirSync(join(ROOT, "src"), { recursive: true }) as string[]).filter((name) => /\.tsx?$/.test(name)).map((name) => [name, read(`src/${name}`)] as const);
const code = sources.map(([, text]) => text).join("\n");

const trees = { "themes/claude.css": postcss.parse(theme), "app.css": postcss.parse(app) };
const rules = Object.entries(trees).flatMap(([file, tree]) => {
  const found: { file: string; rule: Rule; selector: string }[] = [];
  tree.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/.test((rule.parent as { name: string }).name)) return;
    // Nested selectors are only the end of what they match.
    let selector = rule.selector;
    for (let up = rule.parent; up && up.type === "rule"; up = up.parent as never) selector = `${(up as Rule).selector} ${selector}`;
    found.push({ file, rule, selector });
  });
  return found;
});

/** Everything between the brackets of each :has(). */
function hasParts(selector: string): { inside: string; before: string; after: string }[] {
  const parts = [];
  for (let at = selector.indexOf(":has("); at >= 0; at = selector.indexOf(":has(", at + 1)) {
    let depth = 1;
    let end = at + 5;
    for (; depth > 0; end += 1) depth += selector[end] === "(" ? 1 : selector[end] === ")" ? -1 : 0;
    parts.push({ before: selector.slice(0, at), inside: selector.slice(at + 5, end - 1), after: selector.slice(end) });
  }
  return parts;
}

describe("rules that keep typing and scrolling fast", () => {
  const withHas = rules.filter(({ rule }) => rule.selector.includes(":has("));

  it("never looks at the style attribute", () => {
    for (const { selector } of rules) expect(selector).not.toMatch(/\[style/);
  });
  it("never asks :has() about something the editor is inside of", () => {
    for (const { selector } of withHas) {
      for (const { before } of hasParts(selector)) expect(before.split(/[\s>+~,]+/).at(-1), selector).not.toMatch(/form|data-promptbox\]|data-composer-box|data-follow-up-composer\]|data-app-composer/);
    }
  });
  it("does not add places where :has() is used", () => {
    // Every one costs a check on each change of the page. Take some away, but think twice before raising this.
    expect(withHas.length).toBeLessThanOrEqual(15);
  });
  it("does not grow", () => {
    expect(theme.length, "themes/claude.css").toBeLessThanOrEqual(147_200);
    expect(app.length, "app.css").toBeLessThanOrEqual(36_900);
  });
  it("watches the page only where that was decided", () => {
    const observers = sources.flatMap(([name, text]) => [...text.matchAll(/new (MutationObserver|ResizeObserver|IntersectionObserver)/g)].map(([, kind]) => `${name}: ${kind}`));
    expect(observers.sort()).toEqual([
      "commands.ts: MutationObserver",
      "composer-line.ts: MutationObserver",
      "composer-line.ts: ResizeObserver",
      "groups.ts: MutationObserver",
      "navigation.tsx: MutationObserver",
      "outline.ts: IntersectionObserver",
      "outline.ts: MutationObserver",
      "questions.ts: MutationObserver",
      "terminal/fence.tsx: MutationObserver",
      "terminal/session.ts: ResizeObserver",
      "thread-lists.tsx: IntersectionObserver",
      "told.tsx: MutationObserver",
    ]);
    expect(code).not.toMatch(/observe\((document\.body|document\.documentElement|document)\b/);
  });
});

/**
 * Selectors that are cheap to match and yet slow everything down: each of them
 * once made opening a thread or scrolling a long one twice as expensive.
 * Chrome cannot tell what they are about, so it looks at half of the page.
 */
describe("rules that keep opening threads and scrolling fast", () => {
  /** What a page is full of, or anything at all. */
  const COMMON = /^(\*|a|button|code|div|i|img|li|ol|p|path|span|svg|td|ul)?(:|$)/;
  /** The parts of a selector with what stands before each: "", " ", ">", "+" or "~". */
  const partsOf = (selector: string) => {
    const parts: { before: string; text: string }[] = [];
    let depth = 0;
    let before = "";
    let text = "";
    for (const char of `${selector.replace(/\s+/g, " ").replace(/ ?([>+~]) ?(?![^([]*[)\]])/g, "$1").trim()} `) {
      if (char === "(" || char === "[") depth += 1;
      if (char === ")" || char === "]") depth -= 1;
      if (depth > 0 || !" >+~".includes(char)) text += char;
      else {
        if (text) parts.push({ before, text });
        text = "";
        before = char;
      }
    }
    return parts;
  };
  /** Selectors in full: a nested one with its parents, a list one by one. */
  const all = rules.flatMap(({ rule }) => {
    const split = (list: string) => postcss.list.comma(list);
    let found = split(rule.selector);
    for (let up = rule.parent; up && up.type === "rule"; up = up.parent as never) {
      found = split((up as Rule).selector).flatMap((parent) => found.map((own) => (own.includes("&") ? own.replaceAll("&", parent) : `${parent} ${own}`)));
    }
    return found.map((selector) => ({ selector, parts: partsOf(selector) }));
  });

  it("reads selectors the way it should", () => {
    expect(partsOf('a[b="c d"] > .e:is(.f .g, h)+i  j')).toEqual([
      { before: "", text: 'a[b="c d"]' },
      { before: ">", text: ".e:is(.f .g, h)" },
      { before: "+", text: "i" },
      { before: " ", text: "j" },
    ]);
    expect(all.length).toBeGreaterThan(700);
  });
  it("looks into the class attribute only at its end", () => {
    // Otherwise every change of a class restyles what is inside: \.name\:with-colon is the way.
    for (const { selector, parts } of all) expect(parts.slice(0, -1).some(({ text }) => /\[class[~*^$|]?=/.test(text)), selector).toBe(false);
  });
  it("names what follows a sibling", () => {
    // "+ div" makes Chrome ask every div of the page about its neighbours.
    for (const { selector, parts } of all) {
      const { before, text } = parts.at(-1)!;
      if (before === "+" || before === "~") expect(text, selector).not.toMatch(COMMON);
      expect(selector).not.toMatch(/\*\s*[+~]/);
    }
  });
  it("puts nothing after :has() but the sidebar and the menu of a message", () => {
    const after = all.filter(({ parts }) => parts.slice(0, -1).some(({ text }) => text.includes(":has("))).map(({ parts }) => parts.at(-1)?.text.replace(/:has\(.*/, ""));
    expect([...new Set(after)].sort()).toEqual(['[data-sidebar="panel"]', '[role="menuitem"]']);
  });
  it("asks :has() only about small things", () => {
    // Around the whole sidebar it cost 20ms on every opened thread.
    for (const { selector, parts } of all) for (const { text } of parts) if (text.includes(":has(")) expect(text, selector).not.toMatch(/app-sidebar-body|data-thread-window|data-page-scroll-viewport|^main|^body/);
  });
  it("ties highlights to a place", () => {
    for (const { selector } of all) if (selector.includes("::highlight(")) expect(selector).toMatch(/\S::highlight\(/);
  });
});

describe("animations that announce elements to the scripts", () => {
  const announced = [...new Set([...code.matchAll(/"(cl-[a-z-]+)"/g)].map(([, name]) => name))].filter((name) => new RegExp(`@keyframes ${name} `).test(theme + app));

  it("has all eleven", () =>
    expect(announced.sort()).toEqual([
      "cl-code-shown", "cl-composer-mounted", "cl-context-card", "cl-group-mounted", "cl-list-mounted", "cl-md-opened", "cl-palette-shown", "cl-path-shown", "cl-question-shown", "cl-sidebar-collapsed", "cl-told-shown",
    ]));
  it.each(announced)("%s is used, lasts 1ms and changes nothing one can see", (name) => {
    const css = theme + app;
    expect(css).toMatch(new RegExp(`animation: ${name} 1ms`));
    const body = new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1].replace(/\s+/g, " ").trim();
    expect(body).toBe("from { outline-color: transparent; }");
  });
});

describe("the tree of nested threads", () => {
  it("steps in by 24px on every level, also on those only a plugin that nests forks can reach", () => {
    const steps: [number, number][] = [];
    trees["themes/claude.css"].walkRules((rule) => {
      rule.each((node) => {
        if (node.type === "decl" && node.prop === "--cl-x") steps.push([rule.selector.split(".w-px ~").length - 1, parseFloat(node.value)]);
      });
    });
    expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((level) => [level, 16 + 24 * (level - 1)]));
  });
});

describe("variables", () => {
  const css = theme + app;
  const defined = new Set([...css.matchAll(/(?:^|[\s{;])(--[a-z0-9-]+)\s*:/g)].map(([, name]) => name));
  for (const [, name] of code.matchAll(/["'](--[a-z-]+)["']/g)) defined.add(name);

  it("of the theme are defined where they are used", () => {
    const missing = [...css.matchAll(/var\((--cl-[a-z-]+)\s*(,)?/g)].filter(([, name, fallback]) => !fallback && !defined.has(name)).map(([, name]) => name);
    expect(missing).toEqual([]);
  });
  it("of the theme are not left over", () => {
    const own = [...defined].filter((name) => name.startsWith("--cl-"));
    expect(own.filter((name) => !css.includes(`var(${name}`))).toEqual([]);
  });
  it("that are colours have a dark twin", () => {
    const tokens = (selector: string) => {
      const found = new Map<string, string>();
      trees["themes/claude.css"].each((node) => {
        if (node.type === "rule" && node.selector.split(",").map((part) => part.trim()).includes(selector)) node.walkDecls(/^--/, ({ prop, value }) => void found.set(prop, value));
      });
      return found;
    };
    const dark = tokens(".dark");
    const isColour = (value: string) => /^(#|rgb)/.test(value);
    // White on clay is the same in both.
    const same = new Set(["--cl-clay", "--cl-clay-hover"]);
    const missing = [...tokens(".light")].filter(([name, value]) => isColour(value) && !dark.has(name) && !same.has(name)).map(([name]) => name);
    expect(missing).toEqual([]);
  });
});

describe("palettes of terminal commands", () => {
  const colours: Record<string, Record<string, [string, string]>> = {};
  trees["themes/claude.css"].walkRules((rule) => {
    const name = rule.selector === ":root" ? "graphite" : /data-cl-command-colors="(\w+)"/.exec(rule.selector)?.[1];
    rule.walkDecls(/^--cl-(command|argument|string)$/, ({ prop, value }) => {
      const pair = /light-dark\((#\w+), (#\w+)\)/.exec(value);
      if (name && pair) (colours[name] ??= {})[prop] = [pair[1], pair[2]];
    });
  });
  const channel = (value: number) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const light = (hex: string) => parts(hex).map(channel).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (one: string, other: string) => {
    const [high, low] = [light(one), light(other)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
  };
  const distance = (one: string, other: string) => Math.hypot(...parts(one).map((value, index) => (value - parts(other)[index]) * 255));
  const names = Object.keys(colours);

  it("are the ten of the setting", () => expect(names).toEqual(["graphite", "classic", "slate", "sage", "clay", "plum", "ocean", "sunset", "violet", "berry"]));
  it.each(names)("%s is easy to read on white and on dark", (name) => {
    for (const [onLight, onDark] of Object.values(colours[name])) {
      expect(contrast(onLight, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(onDark, "#191919")).toBeGreaterThanOrEqual(4.5);
    }
  });
  it.each(names)("%s tells the program from what it is given", (name) => {
    const { "--cl-command": program, "--cl-argument": argument } = colours[name];
    expect(distance(program[0], argument[0])).toBeGreaterThan(35);
  });
  it("can be told apart in the light theme", () => {
    // The complaint was that the calm ones all looked the same on white.
    for (const [index, name] of names.entries()) {
      for (const other of names.slice(index + 1)) {
        const apart = ["--cl-command", "--cl-argument"].map((prop) => distance(colours[name][prop][0], colours[other][prop][0]));
        expect(Math.max(...apart), `${name} and ${other}`).toBeGreaterThan(30);
      }
    }
  });
  it.each(["ocean", "sunset", "violet", "berry"])("%s is bright: quoted text has a third colour", (name) => expect(colours[name]["--cl-string"]).toBeDefined());
  it("classic is blue and green", () => {
    const [red, green, blue] = parts(colours.classic["--cl-command"][0]);
    expect(blue).toBeGreaterThan(Math.max(red, green));
    const [r, g, b] = parts(colours.classic["--cl-argument"][0]);
    expect(g).toBeGreaterThan(Math.max(r, b));
  });
});

describe("icons", () => {
  const shapes = [...theme.matchAll(/^svg\[data-icon="(\w+)"\] > path \{ d: path\("([^"]+)"\); \}$/gm)].map(([, name, d]) => [name, d] as const);
  const masks = new Map([...theme.matchAll(/^svg\[data-icon="(\w+)"\] \{ --cl-icon: (.+); \}$/gm)].map(([, name, mask]) => [name, mask]));

  it("are what the script makes, not edited by hand", () => {
    const copy = mkdtempSync(join(tmpdir(), "claude-look-icons-"));
    cpSync(join(ROOT, "scripts"), join(copy, "scripts"), { recursive: true });
    cpSync(join(ROOT, "themes"), join(copy, "themes"), { recursive: true });
    execFileSync(process.execPath, [join(copy, "scripts/icons.mjs")]);
    expect(readFileSync(join(copy, "themes/claude.css"), "utf8")).toBe(theme);
  });
  it("has all of them", () => expect(shapes.map(([name]) => name)).toMatchSnapshot());
  it.each(shapes)("%s has the same shape for Safari", (name, d) => expect(masks.get(name)).toContain(`d='${d}'`));
  it("covers every icon the plugin draws itself", () => {
    const own = [...code.matchAll(/(?:<Icon name=|data-icon=|icon: |"builtin:[\w-]+": )"([A-Z]\w+)"/g)].map(([, name]) => name);
    expect(own.length).toBeGreaterThan(8);
    expect(own.filter((name) => !masks.has(name))).toEqual([]);
  });
});

describe("for other developers", () => {
  it("has nobody's name in it", () => expect(code + read("server.ts") + theme + app).not.toMatch(/art[eyё]m|артём/i));
  it("asks for the bb it was made for", () => {
    const { engines } = JSON.parse(read("package.json")) as { engines: Record<string, string> };
    expect(engines).toEqual({ bb: ">=0.52", bbPluginSdk: ">=0.6.255" });
  });
});
