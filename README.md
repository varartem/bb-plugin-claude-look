# Claude Look for bb

The type, spacing and manners of the Claude desktop app in [bb](https://getbb.app), in light and dark, on the desktop and on a phone.

![A thread in Claude Look](screenshots/thread.png)

Install it from the bb plugin store, or with

```bash
bb plugin install https://github.com/varartem/bb-plugin-claude-look.git
```

After that the plugin turns on its theme and its sidebar navigation, unless you had picked others.

## What changes

- **Chat.** One column of 960 px, with tables and code as wide as the text. Steps are plain grey lines, and message actions stand in a row of icons. While the agent works, the end of the chat stays clear of the message box.
- **Message box.** One line until the text needs more. When it takes over a third of the window, an arrow folds it into one line with the number of attachments. Start typing anywhere, and the text goes to the box.
- **Commands.** Shell blocks are cards with Run and Copy. A block in an answer runs in a live terminal right below: answer prompts, press Ctrl-C, go on typing. Its exit code and output go to the agent, which replies at once. Commands in Markdown files and in blocks without a language open in the terminal panel. Ten palettes for their colours.
- **Questions of the agent.** One card in the place of the message box. Choose with a click, a letter or a digit, or write an answer of your own in its row.
- **Sidebar.** Plain rows on top that you can hide and reorder under More → Customize. Sections group into folders. Filters for Recent, Active, Input and Unread. Nested threads are joined by branches. Folded, the sidebar slides out when you point at the edge of the window.
- **Child threads.** When children finish while their parent rests, their names join the "Worked for" line. A click opens the first two lines of each report with the time it took, and leads to the very message.
- **Limits, model and context** under the message box: a ring per provider with every number on hover, and a model menu with effort, Ultracode and fast mode.
- **Search, files, queue and dialogs** in the same style, and a new greeting every time bb opens.
- **Phone.** The same look a size larger, with sheets instead of menus.

## Settings

| Setting | What it does |
| --- | --- |
| Greeting, Your name, Show a greeting | The line on the New thread screen: your own, one from a list, with your name or without, or none |
| Plan limits, Show the pace of plan limits | Rings or bars, and a mark that shows how much of the period has passed |
| Colours of terminal commands | One of ten palettes |
| Send command results to the agent | On by default. Off: results of commands you run from an answer stay in the terminal |
| Monochrome provider icons | Grey marks of Claude, Codex and others |

## Good to know

- The permission mode, environment and branch below the message box are hidden. A new thread takes those you used last. Change them with `bb thread spawn` and `bb thread tell --permission-mode`, or by switching to another theme for a moment.
- The output of a command you run from an answer, up to its last 20,000 characters, is sent to the agent of the thread. Turn that off before you run commands that print secrets.
- Folders show when the thread list is organized by section.
- Turn off **Inline Terminal**, which is part of this plugin now, and **Sidebar Beautifier**, which draws in the same place. [Markdown Composer](https://github.com/varartem/bb-plugin-markdown-composer) works along with it.
- The theme leans on the markup of bb 0.52. After a large update of bb single parts may fall back to its own look.

## Turn it off

```bash
bb theme set default
bb settings ui reset sidebar.navigationProvider
bb plugin disable claude-look
```

## Develop

```bash
npm install
npm run typecheck
npm run test:unit
npm run test:e2e
bb plugin build
```

The tests start a bb of their own with a scripted agent, so they cost no tokens and do not touch yours. How the plugin is built and what its rules are is described in Russian in [docs/README.ru.md](docs/README.ru.md), [test/README.md](test/README.md) and [AGENTS.md](AGENTS.md).

## Licence

MIT, see [LICENSE](LICENSE). The terminal comes from the plugin Inline Terminal by Dmitrii Maksimov, also MIT: [licenses/inline-terminal.txt](licenses/inline-terminal.txt).

Claude Look is an independent project and is not affiliated with Anthropic.
