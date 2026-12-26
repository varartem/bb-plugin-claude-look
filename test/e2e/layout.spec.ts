import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { rest, scenes } from "./scenes.ts";

/**
 * A text picture of every scene: where each element one can see is, how large
 * it is and how it is drawn. The pictures are in __layout__, so a change of the
 * look shows as a diff one can read. Made on macOS with the bb named in the
 * README; after an update of bb look at the diff, then run with -u.
 */
const picture = (page: Page) =>
  page.evaluate(() => {
    const round = (value: number) => Math.round(value * 2) / 2;
    // Without the address of the stand, which has another port every time.
    const hash = (text: string) => { let sum = 5381; for (const sign of text.replaceAll(location.origin, "")) sum = ((sum * 33) ^ sign.charCodeAt(0)) >>> 0; return sum.toString(36); };
    const lines: string[] = [];
    const clear = "rgba(0, 0, 0, 0)";
    const nameOf = (element: Element) => {
      const icon = element.getAttribute("data-icon");
      const own = [...element.classList].find((name) => name.startsWith("cl-"));
      const part = icon ? `icon ${icon}` : own ? `.${own}` : element.tagName.toLowerCase();
      return element.ariaLabel && !/\d/.test(element.ariaLabel) ? `${part} "${element.ariaLabel.slice(0, 40)}"` : part;
    };
    const boxStyle = (style: CSSStyleDeclaration) => {
      const found: string[] = [];
      if (style.backgroundColor !== clear) found.push(`bg ${style.backgroundColor}`);
      if (style.backgroundImage !== "none") found.push(`image ${hash(style.backgroundImage)}`);
      if (style.maskImage && style.maskImage !== "none") found.push(`mask ${hash(style.maskImage)}`);
      const sides = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
      if (sides.some((side) => side !== "0px")) {
        const colour = [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor].find((_, index) => sides[index] !== "0px");
        if (colour !== clear) found.push(`border ${sides.join(" ")} ${colour}`);
      }
      if (found.length && style.borderRadius !== "0px") found.push(`round ${style.borderRadius}`);
      if (style.boxShadow !== "none") found.push(`shadow ${hash(style.boxShadow)}`);
      return found;
    };

    const visit = (element: Element, opacity: number) => {
      const style = getComputedStyle(element);
      if (style.display === "none" || element.matches("iframe, .sr-only, .xterm")) return;
      const seen = opacity * Number(style.opacity);
      if (seen === 0) return;
      const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
      const inside = right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
      // Only what is on the screen: below it bb guesses how long a list is, and not always the same.
      // An hour is as wide as its digits, and they are others every time.
      const isHour = element.matches("time") && /^\d+:\d+/.test(element.textContent.trim());
      const place = isHour ? `${round(left)},${round(top)}` : `${round(left)},${round(top)} ${round(Math.min(right, innerWidth) - left)}x${round(Math.min(bottom, innerHeight) - top)}`;
      if (style.visibility === "visible" && inside && width > 0 && height > 0) {
        const found = boxStyle(style);
        const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.nodeValue!.trim()).filter(Boolean).join(" ");
        if (text) {
          const words = text.replace(/\d+/g, "0").replace(/\s+/g, " ").slice(0, 36);
          found.unshift(`"${words}" ${style.fontSize}/${style.lineHeight} ${style.fontWeight} ${style.fontFamily.split(",")[0].replaceAll('"', "")} ${style.color}`);
        }
        const path = element.matches("svg[data-icon]") ? element.querySelector("path") : null;
        if (path) found.push(`${style.color} shape ${hash(getComputedStyle(path).getPropertyValue("d"))} line ${getComputedStyle(path).strokeWidth}`);
        for (const pseudo of ["::before", "::after"]) {
          const extra = getComputedStyle(element, pseudo);
          if (extra.content === "none" || extra.content === "normal" || extra.display === "none") continue;
          const drawn = boxStyle(extra);
          if (drawn.length || extra.content.length > 2) found.push(`${pseudo.slice(2)} ${extra.content.slice(0, 24)} ${extra.width}x${extra.height} ${drawn.join(" ")}`.trim());
        }
        if (seen < 1) found.push(`opacity ${Math.round(seen * 100) / 100}`);
        if (found.length || element.matches("button, input, a, progress, [role=switch], [role=option]")) lines.push(`${nameOf(element)} @ ${place}${found.length ? ` · ${found.join(" · ")}` : ""}`);
      }
      if (element.matches("svg")) return;
      for (const child of element.children) visit(child, seen);
    };
    visit(document.body, 1);
    return `${lines.join("\n")}\n`;
  });

for (const scene of scenes) {
  for (const scheme of scene.dark ? (["light", "dark"] as const) : (["light"] as const)) {
    const name = scheme === "dark" ? `${scene.name}-dark` : scene.name;
    test(name, async ({ page, app, world }) => {
      test.skip(name.includes("markdown-composer") && !world.plugins.composer, "Markdown Composer is not at hand");
      if (scheme === "dark") await app.dark();
      await scene.show({ page, app, world });
      await rest(page);
      expect(await picture(page)).toMatchSnapshot(`${name}.txt`);
    });
  }
}
