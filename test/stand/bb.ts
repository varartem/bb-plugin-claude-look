import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export type Sdk = BbPluginApi["sdk"];

export const ROOT = resolve(import.meta.dirname, "../..");
/** Where bb's clock starts in every run, and what the clock of the page shows. */
export const STARTED_AT = Date.parse("2026-03-02T10:00:05Z");
export const SHOWN_AT = Date.parse("2026-03-02T12:30:40Z");

/** The bb that is tested against: the installed app, or a bb-app package in BB_APP. */
export function locateBb(): string {
  const places = [process.env.BB_APP, "/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app"];
  const found = places.find((place) => place && existsSync(join(place, "dist/bb-app.js")));
  if (!found) throw new Error("bb was not found. Install the bb app, or point BB_APP to an unpacked bb-app package.");
  return found;
}

const port = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });

export interface Bb {
  url: string;
  dir: string;
  sdk: Sdk;
  /** Runs a command of the bb CLI against this server. */
  cli: (...args: string[]) => string;
  stop: () => Promise<void>;
}

/**
 * Starts a bb of its own: own data, own home, a clock that starts at a fixed
 * time. The variables of the bb the tests may be run from are not passed on.
 */
export async function startBb(dir: string): Promise<Bb> {
  const app = locateBb();
  const home = join(dir, "home");
  const data = join(dir, "data");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(data, "plugins"), { recursive: true });
  const [server, daemon] = await Promise.all([port(), port()]);
  const proxies = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(https?|no)_proxy$/i.test(name)));
  const env = {
    ...proxies,
    PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin`,
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    HOME: home,
    SHELL: "/bin/sh",
    LANG: "en_US.UTF-8",
    TZ: "UTC",
    BB_DATA_DIR: data,
    BB_TELEMETRY: "false",
    BB_SKIP_ONBOARDING: "true",
    // Nothing of a test run goes to the network.
    BB_MARKETPLACE_URL: "http://127.0.0.1:9",
  };
  const log = openSync(join(dir, "bb.log"), "a");
  const child: ChildProcess = spawn(
    process.execPath,
    [join(app, "dist/bb-app.js"), "--data-dir", data, "--server-port", `${server}`, "--host-daemon-port", `${daemon}`, "--no-in-app-updates", "--bundled"],
    {
      env: { ...env, NODE_OPTIONS: `--import ${pathToFileURL(join(import.meta.dirname, "clock.mjs"))}`, CL_CLOCK: `${STARTED_AT}`, CL_CLOCK_REAL: `${Date.now()}` },
      stdio: ["ignore", log, log],
    },
  );
  const url = `http://127.0.0.1:${server}`;
  const stop = async () => {
    if (child.exitCode !== null) return;
    const gone = new Promise((done) => child.once("exit", done));
    child.kill("SIGINT");
    const timer = setTimeout(() => child.kill("SIGKILL"), 5_000);
    await gone;
    clearTimeout(timer);
  };

  const { createBBSdk } = (await import(pathToFileURL(join(app, "dist/index.js")).href)) as { createBBSdk: (options: { baseUrl: string; fetch: typeof fetch }) => Sdk };
  // cli() below holds up this process. Meanwhile bb may close a connection that lay idle, and the
  // next request would go into it. A turn of the event loop first, and the closing is noticed.
  const sdk = createBBSdk({
    baseUrl: url,
    fetch: async (...request) => {
      await new Promise((done) => setTimeout(done, 5));
      return fetch(...request);
    },
  });
  const deadline = Date.now() + 30_000;
  for (;;) {
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`bb did not start:\n${readFileSync(join(dir, "bb.log"), "utf8").slice(-2_000)}`);
    }
    // Threads need the machine, which joins a moment after the server is up.
    const hosts = await sdk.hosts.list().catch(() => []);
    if (hosts.some((host) => host.status === "connected")) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  return {
    url,
    dir,
    sdk,
    cli: (...args) => execFileSync(process.execPath, [join(app, "dist/bb.js"), ...args], { env: { ...env, BB_SERVER_URL: url }, encoding: "utf8", timeout: 60_000 }),
    stop,
  };
}

/** bb builds plugins with tools it downloads once. Those of the user's bb save the download. */
export function lendToolchain(dir: string) {
  const own = join(homedir(), ".bb/plugins");
  const target = join(dir, "data/plugins");
  mkdirSync(target, { recursive: true });
  if (!existsSync(own)) return;
  for (const name of readdirSync(own)) {
    if (name.startsWith("toolchain-") && !name.includes("staging")) cpSync(join(own, name), join(target, name), { recursive: true });
  }
}

export function copyStand(from: string, to: string) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  execFileSync("cp", process.platform === "darwin" ? ["-Rc", `${from}/data`, to] : ["-R", `${from}/data`, to]);
  for (const name of ["daemon.lock", "daemon.lock.lock", "bb-app-runtime.json"]) rmSync(join(to, "data", name), { recursive: true, force: true });
}

