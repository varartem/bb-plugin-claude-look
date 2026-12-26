/*
 * From the plugin Inline Terminal, Copyright (c) 2026 Dmitrii Maksimov, under
 * the MIT licence in licenses/inline-terminal.txt. Changed since.
 */
import { experimental_Icon as Icon, useBbNavigate, useSdk, useSettings, type ExperimentalCodeFenceRendererProps } from "@get-bb/plugin-sdk/app";
import "@xterm/xterm/css/xterm.css";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { commandFromFence, hashText } from "./command";
import { useClaimedFenceKey, useInlineTerminal } from "./session";

/**
 * A shell command in an answer. Run stands beside Copy on its card and opens a
 * terminal right below, in which one can go on typing. What came of it goes to
 * the agent, which answers at once.
 *
 * Commands anywhere else, in files and in blocks without a language, are run by
 * src/commands.ts in the panel on the right: bb gives those to no renderer.
 */
export function ShellFence({ code, language, status, index, message, Original }: ExperimentalCodeFenceRendererProps) {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const { values } = useSettings();
  const autoSend = values === undefined ? undefined : values.autoSendResult !== false;
  const command = commandFromFence(code);
  const isReady = status !== "streaming" && command !== "";
  const fenceKey = useClaimedFenceKey(isReady ? `${message.threadId}#${message.id}#${language}#${index}#${hashText(command)}` : null);
  const term = useInlineTerminal(sdk, message.threadId, fenceKey, autoSend);
  const isLive = term.state === "running" || term.state === "starting";
  const hasSession = term.terminalId !== null;
  const source = useRef<HTMLDivElement>(null);
  const [toolbar, setToolbar] = useState<HTMLSpanElement | null>(null);

  // bb has no place for a button of ours on its card, so one is added to its
  // toolbar. Nothing of bb's is moved or replaced.
  useLayoutEffect(() => {
    const element = source.current;
    if (!element) return;
    const place = document.createElement("span");
    place.dataset.inlineTerminalAction = "";
    const attach = () => {
      const buttons = element.querySelector("[data-clipboard-ignore]")?.lastElementChild;
      if (!(buttons instanceof HTMLElement) || place.parentElement === buttons) return;
      buttons.prepend(place);
      setToolbar(place);
    };
    attach();
    const watch = new MutationObserver(attach);
    watch.observe(element, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      place.remove();
    };
  }, []);

  const label = !isReady ? "Waiting for the block to finish" : isLive ? "Command is running" : hasSession ? "Run again" : "Run";
  const run = () => void (hasSession ? term.close() : Promise.resolve()).then(() => term.run(command));
  return (
    <div data-inline-terminal-fence={fenceKey ?? ""}>
      <div ref={source}>
        <Original />
      </div>
      {toolbar
        ? createPortal(
            <button type="button" className="cl-run" disabled={isLive || !isReady || fenceKey === null} title={label} aria-label={isReady ? `${label}: ${command}` : label} onClick={run}>
              <Icon name={hasSession && !isLive ? "RotateCcw" : "Play"} />
            </button>,
            toolbar,
          )
        : null}
      {term.error === null ? null : (
        <p role="alert" className="cl-terminal-error">
          {term.error}
        </p>
      )}
      {hasSession ? (
        <div className="cl-terminal" onClick={() => term.termRef.current?.focus()}>
          <div ref={term.hostRef} />
          {isLive ? (
            <button
              type="button"
              title="Open in the terminal panel"
              aria-label="Open in the terminal panel"
              onClick={(event) => {
                event.stopPropagation();
                if (term.terminalId !== null) void navigate.experimental_openTerminal({ terminalId: term.terminalId });
              }}
            >
              <Icon name="Terminal" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
