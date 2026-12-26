import { defineConfig, devices } from "@playwright/test";

const desktop = {
  channel: "chrome",
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  // Emulation alone rounds a line of 1.5px down to 1px, which a real Retina screen does not.
  launchOptions: { args: ["--force-device-scale-factor=2"] },
};

const phone = { ...devices["iPhone 15 Pro"], viewport: { width: 402, height: 780 } };
const pictures = [/layout\.spec\.ts$/, /pixels\.spec\.ts$/];

/**
 * Every worker has a bb of its own, copied from the one global-setup.ts makes.
 * Files named *.phone.spec.ts run on an iPhone's WebKit, the rest in Chrome.
 */
export default defineConfig({
  testDir: "test/e2e",
  globalSetup: "./test/e2e/global-setup.ts",
  // Two runs side by side must not clear each other's results.
  outputDir: process.env.CL_RESULTS ?? (process.env.CL_PIXELS ? "test/.results-pixels" : "test/.results"),
  snapshotPathTemplate: process.env.CL_PIXELS ? `${process.env.CL_PIXELS}/{arg}{ext}` : "test/e2e/__layout__/{arg}{ext}",
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: 5,
  timeout: 20_000,
  expect: { timeout: 4_000 },
  reporter: [["list"]],
  use: { locale: "en-US", timezoneId: "UTC", colorScheme: "light", actionTimeout: 4_000 },
  projects: [
    { name: "desktop", testIgnore: [/\.phone\.spec\.ts$/, ...pictures], use: desktop },
    { name: "phone", testMatch: /\.phone\.spec\.ts$/, use: phone },
    // Pictures of whole screens. A project has its own workers, and so a bb no other test has touched.
    { name: "layout", testMatch: pictures[0], grepInvert: / phone-/, use: desktop },
    { name: "layout-phone", testMatch: pictures[0], grep: / phone-/, use: phone },
    // Not a test: draws the pictures for the README and the store. See npm run screenshots.
    ...(process.env.CL_SCREENSHOTS ? [{ name: "screenshots", testMatch: /screenshots\.ts$/, use: { ...desktop, viewport: undefined, deviceScaleFactor: undefined } }] : []),
    ...(process.env.CL_PIXELS
      ? [
          { name: "pixels", testMatch: pictures[1], grepInvert: / phone-/, use: desktop },
          { name: "pixels-phone", testMatch: pictures[1], grep: / phone-/, use: phone },
        ]
      : []),
  ],
});
