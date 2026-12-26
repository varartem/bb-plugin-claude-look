import { cpSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { locateBb, ROOT } from "./bb.ts";

/** Writes the scripted agent out as a plugin for one provider and returns its folder. */
export function writeAgent(dir: string, name: "claude" | "codex"): string {
  const id = name === "claude" ? "claude-code" : "codex";
  const target = join(dir, "plugins", `stand-${name}`);
  mkdirSync(target, { recursive: true });
  cpSync(join(ROOT, "test/stand/agent"), target, { recursive: true });
  symlinkSync(join(ROOT, "node_modules"), join(target, "node_modules"));
  // The stand has marks of its own. In pictures for people stand those of bb.
  if (process.env.CL_SCREENSHOTS) cpSync(join(locateBb(), "server/dist/builtin-plugins", `provider-${id}`, `icons/${id}.svg`), join(target, `icons/${name}.svg`));
  writeFileSync(join(target, "id.ts"), `export const ID = "${id}" as const;\n`);
  writeFileSync(
    join(target, "package.json"),
    JSON.stringify({
      name: `bb-plugin-stand-${name}`,
      version: "0.0.1",
      type: "module",
      private: true,
      engines: { bb: ">=0.52", bbPluginSdk: ">=0.6.255" },
      bb: {
        name: `Stand ${name}`,
        description: "Scripted answers, models and limits, for the tests of Claude Look.",
        branding: { icon: `./icons/${name}.svg` },
        server: "./server.ts",
        host: "./host.ts",
      },
    }),
  );
  return target;
}

/**
 * bb builds a plugin where it lies. The folder it comes from may be the one the
 * user's own bb runs, so the stand always builds a copy.
 */
export function copyPlugin(dir: string, from: string): string {
  const source = realpathSync(from);
  // A copy bb keeps of a Git plugin lies in a folder named by its commit.
  const name = /^[0-9a-f]{40}$/.test(basename(source)) ? basename(join(source, "..")) : basename(source);
  const target = join(dir, "plugins", name);
  const skipped = new Set(["node_modules", "dist", ".git", "test", ".claude"].map((item) => join(source, item)));
  cpSync(source, target, { recursive: true, filter: (path) => !skipped.has(path) });
  symlinkSync(join(source, "node_modules"), join(target, "node_modules"));
  return target;
}
