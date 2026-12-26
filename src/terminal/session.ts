/*
 * From the plugin Inline Terminal, Copyright (c) 2026 Dmitrii Maksimov, under
 * the MIT licence in licenses/inline-terminal.txt. Changed since.
 */
import { experimental_useCodeTheme, type useSdk } from "@get-bb/plugin-sdk/app";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal, type IMarker, type ITheme } from "@xterm/xterm";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EXIT_OSC, decodeBase64, encodeBase64, newNonce, parseWrapperOsc, resultMessage, terminalTitle, wrapperArgv } from "./command";

type Sdk = ReturnType<typeof useSdk>;
type RunState = "idle" | "starting" | "running" | "exited" | "error";
interface RunRecord {
  command: string;
  nonce: string;
  reported: boolean;
}
interface QueuedResult {
  terminalId: string;
  command: string;
  exitCode: number;
  output: string;
}

const MIN_ROWS = 3;
/** The pty always gets this height, so full-screen programs lay out for the capped window. */
const MAX_ROWS = 14;
const POLL_FAST_MS = 60;
const POLL_IDLE_MAX_MS = 250;
const DEFAULT_FONT_FAMILY = "ui-monospace, SFMono-Regular, Menlo, monospace";

function terminalTypography() {
  const root = getComputedStyle(document.documentElement);
  const size = Number(root.getPropertyValue("--bb-fonts-terminal-size").trim());
  return {
    fontFamily: root.getPropertyValue("--font-terminal").trim() || DEFAULT_FONT_FAMILY,
    fontSize: Number.isFinite(size) && size >= 10 && size <= 32 ? size : 12,
  };
}

/** Storage lives per browser tab, so scrolling away or reloading reattaches instead of losing the session. */
const sessionKey = (fenceKey: string) => `inline-terminal:session:${fenceKey}`;
const runKey = (terminalId: string) => `inline-terminal:run:${terminalId}`;

function readRun(terminalId: string): RunRecord | null {
  const raw = sessionStorage.getItem(runKey(terminalId));
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as Partial<RunRecord>;
    if (typeof value.command !== "string" || typeof value.nonce !== "string") return null;
    return { command: value.command, nonce: value.nonce, reported: value.reported === true };
  } catch {
    return null;
  }
}

function updateRun(terminalId: string, patch: Partial<RunRecord>): void {
  const current = readRun(terminalId);
  if (current !== null) sessionStorage.setItem(runKey(terminalId), JSON.stringify({ ...current, ...patch }));
}

/** Fences the host gives the same id and index (seen within one agent turn) each get their own slot. */
const claimedFenceKeys = new Set<string>();
export function useClaimedFenceKey(baseKey: string | null): string | null {
  const [claimed, setClaimed] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (baseKey === null) {
      setClaimed(null);
      return;
    }
    let slot = 0;
    while (claimedFenceKeys.has(`${baseKey}#${slot}`)) slot += 1;
    const key = `${baseKey}#${slot}`;
    claimedFenceKeys.add(key);
    setClaimed(key);
    return () => {
      claimedFenceKeys.delete(key);
    };
  }, [baseKey]);
  return claimed;
}

/** Resolves any CSS color (oklch, var-based) to rgb() by painting it. */
function resolveColor(cssValue: string, fallback: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx === null || cssValue.trim() === "") return fallback;
  ctx.fillStyle = fallback;
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = cssValue;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

function themeFrom(element: HTMLElement): ITheme {
  const style = getComputedStyle(element);
  const foreground = resolveColor(style.color, "#eee");
  return {
    background: resolveColor(style.backgroundColor, "#111"),
    foreground,
    cursor: foreground,
    selectionBackground: "rgba(128, 128, 128, 0.35)",
  };
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Rendered text from `fromLine` to the cursor, with wrapped rows rejoined. */
function bufferText(term: Terminal, fromLine: number): string {
  const buffer = term.buffer.active;
  const lastLine = buffer.baseY + buffer.cursorY;
  let text = "";
  for (let y = Math.max(0, fromLine); y <= lastLine; y += 1) {
    const line = buffer.getLine(y);
    if (line === undefined) continue;
    const separator = y === fromLine || line.isWrapped ? "" : "\n";
    text += separator + line.translateToString(true);
  }
  return text;
}

export function useInlineTerminal(sdk: Sdk, threadId: string, fenceKey: string | null, autoSend: boolean | undefined) {
  const codeTheme = experimental_useCodeTheme();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const storedSession = (key: string | null) => (key === null ? null : sessionStorage.getItem(sessionKey(key)));
  const [boundKey, setBoundKey] = useState(fenceKey);
  const [terminalId, setTerminalId] = useState<string | null>(() => storedSession(fenceKey));
  const [state, setState] = useState<RunState>(terminalId === null ? "idle" : "starting");
  const [error, setError] = useState<string | null>(null);

  if (boundKey !== fenceKey) {
    const stored = storedSession(fenceKey);
    setBoundKey(fenceKey);
    setTerminalId(stored);
    setState(stored === null ? "idle" : "starting");
    setError(null);
  }

  const remember = useCallback(
    (id: string | null) => {
      if (fenceKey !== null) {
        if (id === null) sessionStorage.removeItem(sessionKey(fenceKey));
        else sessionStorage.setItem(sessionKey(fenceKey), id);
      }
      setTerminalId(id);
    },
    [fenceKey],
  );

  const deliver = useCallback(
    async ({ command, exitCode, output }: QueuedResult) => {
      setError(null);
      try {
        await sdk.threads.send({
          threadId,
          mode: "queue-if-active",
          input: [
            { type: "text", text: resultMessage(command, exitCode, output), mentions: [], visibility: "agent-only" },
          ],
        });
      } catch (cause) {
        setError(`Could not send the result: ${errorText(cause)}`);
      }
    },
    [sdk, threadId],
  );

  const autoSendRef = useRef(autoSend);
  autoSendRef.current = autoSend;
  const deliverRef = useRef(deliver);
  deliverRef.current = deliver;
  const awaitingSettingsRef = useRef<QueuedResult | null>(null);

  useEffect(() => {
    const queued = awaitingSettingsRef.current;
    if (queued === null || autoSend === undefined) return;
    awaitingSettingsRef.current = null;
    if (autoSend) void deliver(queued);
  }, [autoSend, deliver]);

  useEffect(() => {
    const host = hostRef.current;
    if (terminalId === null || host === null) return;
    const term = new Terminal({
      rows: MIN_ROWS,
      ...terminalTypography(),
      cursorBlink: true,
      scrollback: 5000,
      theme: themeFrom(host),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    if (readRun(terminalId)?.reported === false) term.focus();

    let outputStart: IMarker | undefined;
    const oscSub = term.parser.registerOscHandler(EXIT_OSC, (data) => {
      const run = readRun(terminalId);
      const signal = run === null ? null : parseWrapperOsc(data, run.nonce);
      if (run === null || signal === null) return false;
      if (signal.kind === "start") {
        outputStart?.dispose();
        outputStart = term.registerMarker(0);
        return true;
      }
      const fromLine = outputStart !== undefined && !outputStart.isDisposed ? outputStart.line : 0;
      const finished: QueuedResult = { terminalId, command: run.command, exitCode: signal.code, output: bufferText(term, fromLine) };
      if (run.reported) return true;
      updateRun(terminalId, { reported: true });
      if (autoSendRef.current === true) void deliverRef.current(finished);
      else if (autoSendRef.current === undefined) awaitingSettingsRef.current = finished;
      return true;
    });

    let disposed = false;
    const abort = new AbortController();
    let wakePoll: (() => void) | null = null;
    const inputSub = term.onData((data) => {
      void sdk.terminals
        .input({ terminalId, dataBase64: encodeBase64(data) })
        .catch(() => {})
        .then(() => wakePoll?.());
    });

    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const pushSize = () => {
      const size = fit.proposeDimensions();
      if (size === undefined || !Number.isFinite(size.cols) || size.cols < 2) return;
      if (size.cols !== term.cols) term.resize(size.cols, term.rows);
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        void sdk.terminals.resize({ terminalId, cols: term.cols, rows: MAX_ROWS }).catch(() => {});
      }, 120);
    };
    const observer = new ResizeObserver(pushSize);
    observer.observe(host);
    pushSize();
    const updateTypography = () => {
      const typography = terminalTypography();
      term.options.fontFamily = typography.fontFamily;
      term.options.fontSize = typography.fontSize;
      pushSize();
    };
    window.addEventListener("bb-fonts:changed", updateTypography);

    const fitRowsToContent = () => {
      const buffer = term.buffer.active;
      const usedRows = buffer.baseY + buffer.cursorY + 1;
      const rows = buffer.type === "alternate" ? MAX_ROWS : Math.min(MAX_ROWS, Math.max(MIN_ROWS, usedRows));
      if (rows !== term.rows) term.resize(term.cols, rows);
    };
    const writeSub = term.onWriteParsed(fitRowsToContent);
    const bufferSub = term.buffer.onBufferChange(fitRowsToContent);

    void (async () => {
      let sinceSeq: number | undefined;
      let delay = POLL_FAST_MS;
      while (!disposed) {
        let woken = false;
        try {
          const out = await sdk.terminals.output({
            terminalId,
            ...(sinceSeq === undefined ? { tailBytes: 256 * 1024 } : { sinceSeq }),
            signal: abort.signal,
          });
          if (disposed) return;
          for (const chunk of out.chunks) term.write(decodeBase64(chunk.dataBase64));
          sinceSeq = out.nextSeq;
          if (out.status === "exited" || out.status === "disconnected") {
            setState("exited");
            return;
          }
          setState("running");
          delay = out.chunks.length > 0 ? POLL_FAST_MS : Math.min(delay * 2, POLL_IDLE_MAX_MS);
        } catch (cause) {
          if (disposed) return;
          setState("error");
          setError(errorText(cause));
          return;
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delay);
          wakePoll = () => {
            woken = true;
            clearTimeout(timer);
            resolve();
          };
        });
        wakePoll = null;
        if (woken) delay = POLL_FAST_MS;
      }
    })();

    return () => {
      disposed = true;
      abort.abort();
      clearTimeout(resizeTimer);
      observer.disconnect();
      window.removeEventListener("bb-fonts:changed", updateTypography);
      oscSub.dispose();
      inputSub.dispose();
      writeSub.dispose();
      bufferSub.dispose();
      outputStart?.dispose();
      term.dispose();
      termRef.current = null;
    };
  }, [sdk, terminalId]);

  // Repaint the existing terminal when bb switches palette or light/dark mode.
  // Keep the shell, scrollback and run record intact.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const term = termRef.current;
      const host = hostRef.current;
      if (term !== null && host !== null) term.options.theme = themeFrom(host);
    });
    return () => cancelAnimationFrame(frame);
  }, [codeTheme.mode, codeTheme.name, codeTheme.theme, terminalId]);

  const run = useCallback(
    async (command: string) => {
      setError(null);
      setState("starting");
      const nonce = newNonce();
      try {
        const session = await sdk.terminals.create({
          scope: { kind: "thread", threadId },
          start: { mode: "argv", argv: wrapperArgv(command, nonce) },
          cols: 100,
          rows: MAX_ROWS,
          title: terminalTitle(command),
        });
        const record: RunRecord = { command, nonce, reported: false };
        sessionStorage.setItem(runKey(session.id), JSON.stringify(record));
        remember(session.id);
      } catch (cause) {
        setState("error");
        setError(errorText(cause));
      }
    },
    [sdk, threadId, remember],
  );

  const close = useCallback(async () => {
    if (terminalId !== null) {
      sessionStorage.removeItem(runKey(terminalId));
      await sdk.terminals.close({ terminalId, mode: "force" }).catch(() => {});
    }
    awaitingSettingsRef.current = null;
    remember(null);
    setState("idle");
    setError(null);
  }, [sdk, terminalId, remember]);

  return { hostRef, termRef, terminalId, state, error, run, close };
}
