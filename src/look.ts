import { useSettings } from "@get-bb/plugin-sdk/app";
import { useEffect } from "react";

const { documentElement: root } = document;

/**
 * Settings that only change colours. They go on the root element, and the
 * theme does the rest. Both the sidebar and the composer call this: either can
 * be the only one mounted.
 */
export function useLook() {
  const { values } = useSettings();
  const isColoured = values && values.monochromeIcons === false;
  const commands = values?.commandColors;
  useEffect(() => {
    if (isColoured !== undefined) root.toggleAttribute("data-cl-icon-colors", isColoured);
  }, [isColoured]);
  useEffect(() => {
    if (typeof commands === "string") root.dataset.clCommandColors = commands;
  }, [commands]);
}
