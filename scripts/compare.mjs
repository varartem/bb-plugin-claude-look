/**
 * Compares the look of the working copy with another version of the plugin,
 * pixel by pixel, on this machine: npm run test:pixels -- [ref] [playwright's own options]
 *
 * The pictures of the other version (HEAD by default) are taken first and are
 * not kept in the repository: they depend on the fonts, the browser and the bb
 * of the machine.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const [first, ...others] = process.argv.slice(2);
const ref = first && !first.startsWith("-") ? first : "HEAD";
const options = ref === first ? others : process.argv.slice(2);
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const commit = git("rev-parse", "--short", ref);
const pictures = join(root, "test/.pixels", commit);
const run = (env, ...args) =>
  spawnSync(join(root, "node_modules/.bin/playwright"), ["test", "--project", "pixels", "--project", "pixels-phone", ...args, ...options], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, CL_PIXELS: pictures, ...env },
  }).status;

if (!existsSync(pictures) || options.length > 0) {
  console.log(`Pictures of ${commit}: ${git("log", "-1", "--format=%s", commit)}`);
  const other = mkdtempSync(join(tmpdir(), "claude-look-"));
  try {
    git("worktree", "add", "--detach", "--force", other, commit);
    symlinkSync(join(root, "node_modules"), join(other, "node_modules"));
    const status = run({ CL_PLUGIN: other }, "--update-snapshots=all");
    if (status !== 0) process.exit(status ?? 1);
  } finally {
    git("worktree", "remove", "--force", other);
    rmSync(other, { recursive: true, force: true });
  }
}
console.log("The working copy against them:");
process.exit(run({}) ?? 1);
