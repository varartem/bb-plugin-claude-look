import { expect, test } from "./fixtures.ts";

/** bb can switch a plugin off while it is in use. Nothing of it may stay behind. */
test("switched off in an open thread it leaves nothing, switched on it is back", async ({ page, app, world }) => {
  await app.thread("commands");
  await expect(page.locator(".cl-run").first()).toBeVisible();
  await page.locator(".ProseMirror").fill("one line and another one. ".repeat(12));
  await expect(page.locator("form[data-promptbox]")).toHaveAttribute("data-cl-multi", "");
  await page.locator("[data-sidebar=trigger]").first().click();
  await expect(page.locator("[data-app-shell]")).toHaveAttribute("data-cl-hold", "");
  await page.keyboard.press("Meta+k");
  await expect(page.locator(".cl-palette-tabs")).toBeVisible();
  try {
    await world.bb.sdk.plugins.disable({ pluginId: "claude-look" });
    for (const left of [".cl-run", ".cl-nav-row", ".cl-model", ".cl-palette-tabs", ".cl-palette-keys", ".cl-outline", "[data-cl-multi]", "[data-cl-hold]", "[data-cl-run]", "[data-cl-model]"]) {
      await expect(page.locator(left), left).toHaveCount(0, { timeout: 8_000 });
    }
  } finally {
    await world.bb.sdk.plugins.enable({ pluginId: "claude-look" });
  }
  await app.thread("commands");
  await expect(page.locator(".cl-run").first(), "blocks that were there before the plugin get their button").toBeVisible();
  await page.evaluate(() => localStorage.clear());
});

test("switched on in an open thread it dresses what is already there", async ({ page, app, world }) => {
  await world.bb.sdk.plugins.disable({ pluginId: "claude-look" });
  try {
    await page.goto(`${world.bb.url}/threads/${world.threads.commands}`);
    await expect(page.locator("[data-message-column=assistant] pre").first()).toBeVisible();
    await expect(page.locator(".cl-run")).toHaveCount(0);
  } finally {
    await world.bb.sdk.plugins.enable({ pluginId: "claude-look" });
    world.bb.cli("theme", "set", "plugin:claude-look:claude");
  }
  await expect(page.locator(".cl-nav-row").first()).toBeVisible({ timeout: 8_000 });
  await expect(page.locator(".cl-model-button")).toBeVisible({ timeout: 8_000 });
  await expect(page.locator(".cl-run").first()).toBeVisible({ timeout: 8_000 });
  void app;
});

test("what bb tells of finished threads goes back to its own look", async ({ page, app, world }) => {
  await app.thread("team");
  await expect(page.locator(".cl-told")).toHaveCount(1);
  try {
    await world.bb.sdk.plugins.disable({ pluginId: "claude-look" });
    for (const left of [".cl-told", "[data-cl-told]"]) await expect(page.locator(left), left).toHaveCount(0, { timeout: 8_000 });
    await expect(page.getByText("3 threads updated")).toBeVisible();
    await expect(page.getByText(/^Worked for/).first()).toBeVisible();
  } finally {
    await world.bb.sdk.plugins.enable({ pluginId: "claude-look" });
    world.bb.cli("theme", "set", "plugin:claude-look:claude");
  }
  await expect(page.locator(".cl-told"), "rows that were there before the plugin are drawn as well").toHaveCount(1, { timeout: 8_000 });
  await expect(page.getByText("3 threads updated")).toBeHidden();
});
