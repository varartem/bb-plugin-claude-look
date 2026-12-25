import { useSettings } from "@get-bb/plugin-sdk/app";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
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

  const greeting = useSettings().values?.greeting;
  const line = (
    <div className="cl-greeting">
      <h1>{typeof greeting === "string" ? greeting : null}</h1>
    </div>
  );
  if (!isPhone) return line;
  return room ? createPortal(line, room) : null;
}
