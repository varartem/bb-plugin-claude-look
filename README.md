# Claude Look for bb

The look and manners of the Claude desktop app in [bb](https://getbb.app): light and dark, desktop and phone.

| ![Chat](screenshots/04-chat.png) | ![Chat](screenshots/05-chat-dark.png) |
| --- | --- |

## Install

From the bb plugin store, or:

```bash
bb plugin install https://github.com/varartem/bb-plugin-claude-look.git
```

Needs bb 0.52 or later. Turn off **Inline Terminal** and **Sidebar Beautifier** if you have them: this plugin does their work.

## Pictures

**Start page**

| ![Start page](screenshots/01-home.png) | ![Start page](screenshots/02-home-dark.png) |
| --- | --- |

**Files next to the chat**

| ![Files next to the chat](screenshots/06-file.png) | ![Files next to the chat](screenshots/07-file-dark.png) |
| --- | --- |

**Commands run right in the answer**

| ![Commands run right in the answer](screenshots/08-terminal.png) | ![Commands run right in the answer](screenshots/09-terminal-dark.png) |
| --- | --- |

**Questions of the agent**

| ![Questions of the agent](screenshots/10-question.png) | ![Questions of the agent](screenshots/11-question-several-dark.png) |
| --- | --- |

**Models, effort, fast mode**

| ![Models, effort, fast mode](screenshots/12-models.png) | ![Models, effort, fast mode](screenshots/13-effort-dark.png) |
| --- | --- |

**Usage of Claude and Codex**

| ![Usage of Claude and Codex](screenshots/14-usage.png) | ![Usage of Claude and Codex](screenshots/15-usage-dark.png) |
| --- | --- |

**Reports of child threads, messages in the queue**

| ![Reports of child threads, messages in the queue](screenshots/16-child-threads.png) | ![Reports of child threads, messages in the queue](screenshots/17-queue-dark.png) |
| --- | --- |

**Long messages, search**

| ![Long messages, search](screenshots/19-long-message.png) | ![Long messages, search](screenshots/18-search-dark.png) |
| --- | --- |

**Rows of the sidebar, sidebar folded**

| ![Rows of the sidebar, sidebar folded](screenshots/20-customize.png) | ![Rows of the sidebar, sidebar folded](screenshots/03-home-focused.png) |
| --- | --- |

## Good to know

- The output of a command you run from an answer goes to the agent. You can turn that off in the plugin settings.
- The permission mode, environment and branch under the message box are hidden. A new thread takes those you used last.
- To go back, run `bb theme set default`, `bb settings ui reset sidebar.navigationProvider` and `bb plugin disable claude-look`.

## Licence

[MIT](LICENSE). The terminal comes from Inline Terminal by Dmitrii Maksimov, [also MIT](licenses/inline-terminal.txt). Not affiliated with Anthropic.

For developers: [docs](docs/README.ru.md) and [tests](test/README.md), in Russian.
