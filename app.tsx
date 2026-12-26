import { definePluginApp } from "@get-bb/plugin-sdk/app";
import { CommandRunner, watchCommands } from "./src/commands";
import { watchComposers } from "./src/composer-line";
import { watchContextCard } from "./src/context-hint";
import { Greeting } from "./src/greeting";
import { registerMessageActions } from "./src/message-actions";
import { ModelMenu } from "./src/model-menu";
import { NavigationRows } from "./src/navigation";
import { watchFiles } from "./src/outline";
import { watchPalette } from "./src/palette";
import { guardSheets } from "./src/phone";
import { watchQuestions } from "./src/questions";
import { watchSidebar } from "./src/sidebar-peek";
import { SHELL_LANGUAGES } from "./src/terminal/command";
import { ShellFence } from "./src/terminal/fence";
import { ToldThreads, watchTold } from "./src/told";
import { typeAnywhere } from "./src/type-anywhere";
import "./app.css";

export default definePluginApp((app) => {
  app.slots.experimental_sidebarNavigation({
    id: "rows",
    title: "Claude rows",
    description: "New thread, search and panels as plain rows, the rest under More.",
    placement: "list",
    component: NavigationRows,
  });

  app.composer.customize({
    id: "greeting",
    scopes: ["new-thread"],
    banners: [{ id: "greeting", chrome: "bare", component: Greeting }],
  });

  app.composer.customize({
    id: "model",
    scopes: ["thread", "new-thread"],
    actions: [{ id: "model", component: ModelMenu }],
  });

  registerMessageActions(app);

  app.slots.experimental_codeFenceRenderer({ id: "shell", languages: SHELL_LANGUAGES, component: ShellFence });

  app.slots.experimental_threadHeaderRow({ id: "commands", component: CommandRunner });
  app.slots.experimental_threadHeaderRow({ id: "told", component: ToldThreads });

  app.contentScripts.register({
    id: "composer-line",
    mount: ({ signal }) => watchComposers(signal),
  });

  app.contentScripts.register({
    id: "context-card",
    mount: ({ signal }) => watchContextCard(signal),
  });

  app.contentScripts.register({
    id: "commands",
    mount: ({ signal }) => watchCommands(signal),
  });

  app.contentScripts.register({
    id: "palette",
    mount: ({ signal }) => watchPalette(signal),
  });

  app.contentScripts.register({
    id: "questions",
    mount: ({ signal }) => watchQuestions(signal),
  });

  app.contentScripts.register({
    id: "sheets",
    mount: ({ signal }) => guardSheets(signal),
  });

  app.contentScripts.register({
    id: "sidebar-peek",
    mount: ({ signal }) => watchSidebar(signal),
  });

  app.contentScripts.register({
    id: "type-anywhere",
    mount: ({ signal }) => typeAnywhere(signal),
  });

  app.contentScripts.register({
    id: "told",
    mount: ({ signal }) => watchTold(signal),
  });

  app.contentScripts.register({
    id: "files",
    mount: ({ signal }) => watchFiles(signal),
  });
});
