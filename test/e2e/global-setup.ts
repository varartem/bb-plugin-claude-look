import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { locateBb, ROOT } from "../stand/bb.ts";
import { findPlugin, seed } from "../stand/seed.ts";

/** Where the stands live: outside of the repository, and gone when the system cleans up. */
export const HOME = process.env.CL_STAND ?? join(tmpdir(), "claude-look-stand");

function filesOf(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path)
    .filter((name) => !["node_modules", "dist", "test", ".git", ".DS_Store"].includes(name))
    .flatMap((name) => filesOf(join(path, name)));
}

/** Made anew only when the plugin, the stand or bb has changed. */
export async function prepare(plugin = ROOT): Promise<string> {
  const hash = createHash("sha1").update(readFileSync(join(locateBb(), "package.json")));
  for (const file of [...filesOf(plugin), ...filesOf(join(ROOT, "test/stand"))].sort()) hash.update(readFileSync(file));
  for (const name of ["project-section-folder", "markdown-composer", "inline-terminal"]) hash.update(findPlugin(`bb-plugin-${name}`) ?? "none");
  const dir = join(HOME, hash.digest("hex").slice(0, 10));
  const ready = join(dir, "stand.json");
  if (!existsSync(ready)) {
    mkdirSync(HOME, { recursive: true });
    // A busy machine may drop a connection while the stand is filled; it is made from nothing, so once more is safe.
    const stand = await seed(dir, plugin).catch((error: unknown) => {
      console.warn(`The stand was not ready, trying again: ${String(error)}`);
      return seed(dir, plugin);
    });
    writeFileSync(ready, JSON.stringify(stand));
  }
  return dir;
}

export default async function globalSetup() {
  process.env.CL_TEMPLATE = await prepare(process.env.CL_PLUGIN);
}
