import { useSettings } from "@get-bb/plugin-sdk/app";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { greet } from "./greetings";
import { usePhone } from "./phone";

/** The room bb leaves above the recent threads on a phone. */
const PHONE_ROOM = '[data-testid="root-compose-compact-leading-spacer"]';

/**
 * Above the composer it takes no height, so the composer stays put whether or
 * not the settings have loaded. On a phone the recent threads are there, and
 * the line goes above them. app.css shows it only under the Claude theme.
 */
export function Greeting() {
  const isPhone = usePhone();
  const [room, setRoom] = useState<Element | null>(null);
  useLayoutEffect(() => setRoom(isPhone ? document.querySelector(PHONE_ROOM) : null), [isPhone]);

  const { values } = useSettings();
  let text: string | null = null;
  // Nothing until the settings are there: a line drawn too early could miss the name.
  if (values && values.showGreeting !== false) {
    const own = typeof values.greeting === "string" ? values.greeting.trim() : "";
    text = own || greet(values.name);
  }
  const line = (
    <div className="cl-greeting">
      <h1>{text}</h1>
    </div>
  );
  if (!isPhone) return line;
  return room ? createPortal(line, room) : null;
}
