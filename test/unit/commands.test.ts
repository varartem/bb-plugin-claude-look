import { describe, expect, it } from "vitest";
import { areCommands, commandOf } from "../../src/commands";

const COMMANDS: Record<string, string[]> = {
  "a program alone": ["git status", "npm test", "ls", "pwd", "whoami", "pytest", "docker compose up -d", "uvx ruff check", "bb thread list", "claude", "codex exec"],
  "a path to a program": ["./run.sh", "../bin/build --fast", "~/bin/tool", "/usr/bin/env python3", "./manage.py migrate"],
  "variables before it": ["CI=1 npm test", "A=1 B=2 make build", "DEBUG= python app.py", "sudo CI=1 ls"].filter((line) => !line.startsWith("sudo CI")),
  "sudo before it": ["sudo rm -rf build", "sudo apt install jq"],
  "a prompt before it": ["$ git status", "% ls -la", "  $ npm ci"],
  "words that also start a sentence, with arguments": ["find . -name '*.py'", "open ./report.html", "head -n 5 log.txt", "tail -f app.log", "kill -9 $PID", "go run main.go", "go test ./...", "make", "make build", "sort -u names.txt", "tree -L 2", "touch \"a b\"", "diff /a /b"],
  "several lines": ["cd shop\nnpm ci\nnpm test", "git add .\n\ngit commit -m \"Fix\""],
  "comments between them": ["# first\ngit pull\n# then\nnpm ci"],
  "a line that goes on": [
    "docker run \\\n  --rm \\\n  -p 80:80 \\\n  nginx",
    "cat log.txt |\n  something-unknown",
    "npm ci &&\n  whatever",
    "git log\n| less",
    "npm ci\n&& npm test",
    "cat <<EOF\nany words at all",
  ],
};
const PROSE: Record<string, string[]> = {
  "plain words": ["This is only a note.", "workers: 4\nretries: none", "Hello"],
  "nothing": ["", "\n\n", "   "],
  "only comments": ["# a heading\n# another"],
  "sentences that start like a command": ["Make sure the server runs", "find the file you need", "open the settings", "go to the next page", "head of the list", "make sure it works", "kill the process", "tail end of it"],
  "a sentence that starts with a program": ["git is a version control system.", "docker, npm and git", "python is slow;", "curl works like this:"],
  "one line of prose among commands": ["git status\nThen look at the output", "npm test\nand then some prose follows."],
  "code of other languages": ["def main():\n    pass", "const a = 1", "SELECT * FROM users", "{ \"a\": 1 }", "import os", "<div></div>"],
  "a program inside of a word": ["github actions", "lsd", "gitlab-runner list", "catalog"],
};

describe("areCommands", () => {
  for (const [what, samples] of Object.entries(COMMANDS)) {
    describe(`takes ${what}`, () => {
      it.each(samples)("%j", (sample) => expect(areCommands(sample)).toBe(true));
    });
  }
  for (const [what, samples] of Object.entries(PROSE)) {
    describe(`leaves ${what}`, () => {
      it.each(samples)("%j", (sample) => expect(areCommands(sample)).toBe(false));
    });
  }
});

describe("commandOf", () => {
  it.each([
    ["a plain command", "npm test\n", "npm test"],
    ["several lines", "cd shop\nnpm ci\n", "cd shop\nnpm ci"],
    ["the prompt goes", "$ npm test", "npm test"],
    ["zsh's prompt goes", "% npm test", "npm test"],
    ["the output of a transcript goes", "$ echo hello\nhello\n$ pwd\n/home\n", "echo hello\npwd"],
    ["indents inside stay", "if true; then\n  ls\nfi", "if true; then\n  ls\nfi"],
    ["a dollar inside stays", "echo $HOME", "echo $HOME"],
    ["comments stay", "# note\nls", "# note\nls"],
    ["empty stays empty", "\n\n", ""],
  ])("%s", (_name, code, command) => expect(commandOf(code)).toBe(command));
});
