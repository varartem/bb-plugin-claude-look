# Claude Look for bb

The look and manners of the Claude desktop app in [bb](https://getbb.app): light and dark, desktop and phone.

![A chat in Claude Look](screenshots/03-chat.png)

## Install

From the bb plugin store, or:

```bash
bb plugin install https://github.com/varartem/bb-plugin-claude-look.git
```

Needs bb 0.52 or later. Turn off **Inline Terminal** and **Sidebar Beautifier** if you have them: this plugin does their work.

## Pictures

| | |
| --- | --- |
| **Start page, folders in the sidebar**<br>![Start page with the sidebar](screenshots/01-home.png) | **Start page, sidebar folded**<br>![Start page](screenshots/02-home-focused.png) |
| **Commands run right in the answer**<br>![A command with its terminal](screenshots/07-terminal.png) | **Files next to the chat**<br>![A Markdown file in the side panel](screenshots/06-file.png) |
| **Questions of the agent**<br>![A question with one answer](screenshots/08-question.png) | **Several answers at once**<br>![A question with several answers](screenshots/09-question-several.png) |
| **Models, effort, fast mode**<br>![The model menu](screenshots/04-models.png) | **Usage of Claude and Codex**<br>![Plan limits](screenshots/05-usage.png) |
| **Reports of child threads**<br>![Child threads](screenshots/10-child-threads.png) | **Search**<br>![Search](screenshots/11-search.png) |
| **Dark**<br>![The dark theme](screenshots/12-dark.png) | |

## Good to know

- The output of a command you run from an answer goes to the agent. You can turn that off in the plugin settings.
- The permission mode, environment and branch under the message box are hidden. A new thread takes those you used last.
- To go back, run `bb theme set default`, `bb settings ui reset sidebar.navigationProvider` and `bb plugin disable claude-look`.

## Licence

[MIT](LICENSE). The terminal comes from Inline Terminal by Dmitrii Maksimov, [also MIT](licenses/inline-terminal.txt). Not affiliated with Anthropic.

For developers: [docs](docs/README.ru.md) and [tests](test/README.md), in Russian.
