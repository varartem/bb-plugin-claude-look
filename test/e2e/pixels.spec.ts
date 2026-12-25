import { expect, test } from "./fixtures.ts";
import { rest, scenes } from "./scenes.ts";

/** The same scenes, compared pixel by pixel with another version of the plugin. See scripts/compare.mjs. */
for (const scene of scenes) {
  for (const scheme of scene.dark ? (["light", "dark"] as const) : (["light"] as const)) {
    const name = scheme === "dark" ? `${scene.name}-dark` : scene.name;
    test(name, async ({ page, app, world }) => {
      if (scheme === "dark") await app.dark();
      await scene.show({ page, app, world });
      await rest(page);
      await expect(page).toHaveScreenshot(`${name}.png`, { maxDiffPixels: 0, threshold: 0, animations: "allow" });
    });
  }
}
