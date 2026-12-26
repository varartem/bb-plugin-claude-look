import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { registerFolders } from "./src/folders";
import { registerNavigationLayout } from "./src/navigation-layout";
import { registerUltracodeEffort } from "./src/ultracode-effort";

export type { foldersContract } from "./src/folders";
export type { layoutContract } from "./src/navigation-layout";
export type { ultracodeContract } from "./src/ultracode-effort";

const DEFAULT_THEME = "default";
const AUTOMATIC = "__automatic__";

export default function plugin(bb: BbPluginApi) {
  bb.settings.define({
    greeting: {
      type: "string",
      label: "Greeting",
      description: "Your own line above the composer on the New thread screen. Leave it empty, and bb opens with a different one every time.",
      default: "",
    },
    name: {
      type: "string",
      label: "Your name",
      description: "Some of the greetings call you by it. Leave it empty, and those are never shown.",
      default: "",
    },
    showGreeting: {
      type: "boolean",
      label: "Show a greeting",
      description: "The line above the composer on the New thread screen. Its place stays empty when this is off.",
      default: true,
    },
    limitsStyle: {
      type: "select",
      label: "Plan limits",
      description:
        "How the limits of your plans look under the message box. Rings: one ring per provider, filled by the limit closest to running out. Bars: one small bar per limit. Point at them for all the numbers.",
      options: ["rings", "bars"],
      experimental_optionLabels: { rings: "Rings", bars: "Bars" },
      default: "rings",
    },
    limitsPace: {
      type: "boolean",
      label: "Show the pace of plan limits",
      description:
        "Adds a mark to every limit in the card that opens when you point at them. The mark shows how much of the period has passed: usage beyond it means the limit runs out before it resets.",
      default: false,
    },
    commandColors: {
      type: "select",
      label: "Colours of terminal commands",
      description: "The palette of shell commands in messages and Markdown files: the program in one tone, what it is given in another.",
      options: ["graphite", "classic", "slate", "sage", "clay", "plum", "ocean", "sunset", "violet", "berry"],
      experimental_optionLabels: {
        graphite: "Graphite",
        classic: "Classic, blue and green",
        slate: "Slate",
        sage: "Sage",
        clay: "Clay",
        plum: "Plum",
        ocean: "Ocean, bright",
        sunset: "Sunset, bright",
        violet: "Violet, bright",
        berry: "Berry, bright",
      },
      default: "graphite",
    },
    autoSendResult: {
      type: "boolean",
      label: "Send command results to the agent",
      description:
        "When a command that you ran from a code block ends, its exit code and output go to the agent as hidden context, and it answers. Turn it off for results to stay in the terminal.",
      default: true,
    },
    monochromeIcons: {
      type: "boolean",
      label: "Monochrome provider icons",
      description: "Draws the marks of Claude, Codex and other providers in grey. Turn it off to see them in their own colours.",
      default: true,
    },
  });

  registerUltracodeEffort(bb);
  registerNavigationLayout(bb);
  registerFolders(bb);

  // Turn the look on right after install, unless another theme or navigation
  // was already picked on purpose.
  bb.onInstall(async () => {
    const theme = await bb.sdk.theme.get();
    if (theme.themeId === DEFAULT_THEME) {
      await bb.sdk.theme.set({
        themeId: `plugin:${bb.pluginId}:claude`,
        faviconColor: theme.faviconColor,
      });
    }

    const { preferences } = await bb.sdk.system.uiPreferences.list();
    const navigation = preferences["sidebar.navigationProvider"];
    if (navigation?.value === AUTOMATIC) {
      await bb.sdk.system.uiPreferences.set({
        key: "sidebar.navigationProvider",
        value: `${bb.pluginId}/rows`,
        expectedRevision: navigation.revision,
      });
    }
  });
}
