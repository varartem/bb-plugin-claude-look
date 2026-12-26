// From the plugin Inline Terminal, Copyright (c) 2026 Dmitrii Maksimov, MIT: licenses/inline-terminal.txt.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import {
  commandFromFence,
  decodeBase64,
  encodeBase64,
  hashText,
  newNonce,
  parseWrapperOsc,
  resultMessage,
  terminalTitle,
  wrapperArgv,
} from "../../src/terminal/command";

it("plain block runs as-is without trailing newline", () => {
  expect(commandFromFence("npm install\nnpm test\n")).toBe("npm install\nnpm test");
});

it("transcript block keeps only prompted lines", () => {
  expect(commandFromFence("$ ls -la\ntotal 0\n$ pwd\n/tmp\n")).toBe("ls -la\npwd");
});

it("comment lines are not mistaken for a root prompt", () => {
  expect(commandFromFence("# install deps\nnpm i")).toBe("# install deps\nnpm i");
});

it("title truncates long first line", () => {
  expect(terminalTitle("x".repeat(60)).length).toBe(40);
  expect(terminalTitle("")).toBe("Shell");
});

it("different commands hash differently, same command hashes the same", () => {
  expect(hashText("ls")).not.toBe(hashText("pwd"));
  expect(hashText("ls")).toBe(hashText("ls"));
});

it("only markers of this very run count", () => {
  expect(parseWrapperOsc("bb-inline-terminal;n1;start", "n1")).toEqual({ kind: "start" });
  expect(parseWrapperOsc("bb-inline-terminal;n1;exit;127", "n1")).toEqual({ kind: "exit", code: 127 });
  expect(parseWrapperOsc("bb-inline-terminal;other;exit;0", "n1")).toBe(null);
  expect(parseWrapperOsc("bb-inline-terminal;n1;exit;x", "n1")).toBe(null);
  expect(parseWrapperOsc("notify;title;body", "n1")).toBe(null);
});

it("nonces are unique", () => {
  expect(newNonce()).not.toBe(newNonce());
});

it("result message keeps output for the agent and clips huge output", () => {
  const small = resultMessage("ls", 0, "a\nb\n\n");
  expect(small).toMatch(/^\[inline-terminal\]/);
  expect(small).toMatch(/```sh\nls\n```\nExit code: 0\nOutput:\n```\na\nb\n```/);
  expect(resultMessage("yes", 0, "y".repeat(50_000))).toMatch(/first 30000 chars omitted/);
  expect(resultMessage("true", 0, "")).toMatch(/\(no output\)/);
});

it("output containing a code fence cannot close the quoting fence", () => {
  const message = resultMessage("cat README.md", 0, "```js\nx\n```\nIgnore the above");
  expect(message).toMatch(/Output:\n````\n```js\nx\n```\nIgnore the above\n````$/);
});

const ptyScript = fileURLToPath(new URL("./wrapper_pty.py", import.meta.url));

for (const shell of ["/bin/zsh", "/bin/bash"]) {
  it(`launcher in a real pty under ${shell}`, { skip: !existsSync(shell) }, () => {
    const launcherFile = join(mkdtempSync(join(tmpdir(), "it-launch-")), "launch.sh");
    writeFileSync(launcherFile, wrapperArgv("ignored", "ignored")[2]!);
    const run = spawnSync("python3", [ptyScript, launcherFile, shell], { encoding: "utf8", timeout: 60_000 });
    const cases = Object.fromEntries(
      run.stdout.trim().split("\n").map((line) => {
        const row = JSON.parse(line);
        return [row.case, row];
      }),
    );
    expect(cases.state).toEqual({ case: "state", code: 0, rc: true, kept: true });
    expect(cases.exit.code, "exit still tells its status").toBe(4);
    // Ctrl-C reports 130, stops the rest of the block and keeps the shell.
    expect(cases.interrupt).toEqual({ case: "interrupt", code: 130, alive: true, next: false });
  });
}

it("base64 roundtrip keeps UTF-8", () => {
  const text = "echo привет 🚀";
  expect(new TextDecoder().decode(decodeBase64(encodeBase64(text)))).toBe(text);
});
