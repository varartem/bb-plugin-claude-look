# Тесты Claude Look

```bash
npm install
npm test                       # всё
npm run test:unit              # логика без браузера, меньше секунды
npm run test:e2e -- sidebar    # один файл в браузере
npm run test:pixels -- main    # попиксельно сравнить рабочую копию с веткой, тегом или коммитом
npm run test:coverage          # какие функции и правила CSS тесты не задели
```

Без аргумента `test:pixels` сравнивает рабочую копию с последним коммитом, допуск — ноль пикселей.

Нужны bb 0.52 (установленное приложение или распакованный пакет `bb-app`, путь в `BB_APP`), Google Chrome и WebKit для Playwright: `npx playwright install webkit`.

## Как устроено

Тесты поднимают **собственный bb**: свой порт, своя папка данных, свой домашний каталог. Ваш bb, его треды и настройки не затрагиваются. Плагин всегда собирается из копии, поэтому `dist` рабочего плагина тесты не переписывают.

| Где | Что |
| --- | --- |
| `stand/agent` | Claude и Codex со сценарными ответами, моделями и лимитами. Токены не тратятся |
| `stand/seed.ts` | Треды на каждый случай: дерево, длинная работа, картинка, ошибка, команды, почти полный контекст |
| `stand/clock.mjs` | Часы стенда всегда идут с одного момента, поэтому даты и «2h ago» не меняются |
| `unit/` | Распознавание команд, лимиты, серверная часть, правила темы, контраст палитр, иконки |
| `e2e/*.spec.ts` | Поведение в Chrome |
| `e2e/*.phone.spec.ts` | То же на экране iPhone в WebKit |
| `e2e/scenes.ts` | Экраны и состояния, которые снимаются целиком |
| `e2e/__layout__/` | Снимки сцен текстом: место, размер, шрифт, цвет и форма каждого видимого элемента |

Стенд собирается один раз и хранится во временной папке, пока не изменятся плагин, стенд или bb. У каждого параллельного процесса своя копия.

## Скорость

Окно тормозит не от сложных правил, а от тех, по которым Chrome не может понять, что именно пересчитать, и пересчитывает полстраницы. Такие правила уже один раз сделали открытие треда в полтора раза дольше, а прокрутку вдвое дороже. `unit/theme` › «rules that keep opening threads and scrolling fast» их не пропускает:

- `[class*="…"]` и `[class~="…"]` не в конце селектора. Имя с двоеточием пишется как `.before\:bg-line`.
- `… + div`, `… ~ span`, `* + *`: сосед без имени.
- `:has()`, после которого что-то ещё стоит, и `:has()` на боковой панели или на окне треда. Вместо него метку ставит скрипт плагина (`data-cl-rows`, `data-cl-filtered`, `data-cl-in`).
- `::highlight()` без элемента перед ним.

`speed.spec.ts` считает в Chrome, сколько элементов пересчитано при открытии тредов с темой и без неё. Считаются элементы, а не время, поэтому загруженная машина тесту не мешает.

## Когда тест упал

- **Обычный тест** называет поведение словами, чинить нужно плагин.
- **`layout`** показывает различия построчно: какой элемент сдвинулся или сменил цвет. Если изменение задумано, посмотрите разницу и обновите снимки: `npm run test:e2e -- --project layout --project layout-phone -u`.
- **После обновления bb** снимки могут измениться без участия плагина. Сравните `npm run test:pixels` со старой версией плагина на новом bb: если различий нет, виноват bb, и снимки можно обновить.

Снимки сделаны на macOS с её системным шрифтом, на другой системе они не совпадут. Остальные тесты от этого не зависят.

## Известные дефекты

Тесты с пометкой `Known defect` описывают, как должно быть, и пока ожидаемо не проходят. Когда дефект исправлен, такой тест сам об этом скажет: уберите из него `test.fail` или `it.fails`.

Сейчас таких нет.

## Чего тесты не видят

- Само приложение bb. Его окно с верхней строкой воспроизводится в Chrome (`window.spec.ts`).
- Настоящий iPhone: клавиатуру, чёлку, жесты системы.
- Отметку «прочитано» из другого процесса: часы копии стенда отстают от часов его тредов, поэтому тест читает только что созданный тред.
- Плагин `markdown-composer` проверяется, если найден рядом или в вашем bb. Иначе эти тесты пропускаются.

## На что жаловались и чем это закрыто

| Жалоба | Тест |
| --- | --- |
| Ширина таблиц и вставок не совпадает с чатом | `chat` › the column, tables |
| Синяя полоска у цитаты в сообщении и в поле ввода | `chat` › a quote, the quote in the message box; `markdown-composer` › a quote; `files` › a quote |
| Серая рамка окна bb | `window` › has no frame |
| Открытие тредов и прокрутка медленнее, чем в чистом bb | `unit/theme` › rules that keep opening threads and scrolling fast; `speed` |
| Не те иконки, не те размеры в верхней строке | `home-menus` › every icon, the header; `window` › the title bar; `unit/theme` › icons |
| Не тот шрифт: секции, фильтры, «Add to chat», «Save draft», меню | `sidebar` › sections; `filters` › have the font; `home-menus` › menus of bb; `composer` › Send |
| Полоса у раскрытого «Worked for», выпирающее «Load earlier activity» | `chat` › finished work |
| «Working…» съезжает вправо при прокрутке вверх | `chat` › “Working…” stays |
| Синяя черта «New» | `chat` › the blue line “New” |
| Режим доступа, окружение и ветка под полем | `composer` › below the box |
| Меню «…» под сообщением, выделение поверх пузыря | `chat` › one's own message, what one can do with an answer |
| Верхние строки сайдбара не уезжают с тредами | `navigation` › scroll away |
| Полоска с кнопками внизу боковой панели | `navigation` › the bottom bar, a button that was hidden in bb; `home.phone` › the buttons of the bottom bar |
| Ultracode всегда на Extra | `model-menu` › Effort; `unit/server` › the effort beside Ultracode |
| Лимиты не видны на новом треде | `limits-context` › are always in sight |
| Меню моделей уходит под поле ввода | `model-menu` › the pointer reaches every model |
| Меню моделей закрывается после каждого выбора | `model-menu` › stays open |
| На вкладке Codex нет Effort и Fast mode | `model-menu` › each tab has its own effort |
| «Hand off to new thread» | `model-menu` › has no handoff row |
| Шторка с Customize уезжает вместе с сайдбаром | `sidebar` › stays out while More and Customize are open |
| Customize ни на что не влияет, нельзя скрыть обновления | `navigation` › Customize, a waiting update |
| Оранжевая точка слишком близко к краю | `navigation` › a waiting update |
| «New thread» не помещается в кнопку | `composer` › “New thread” fits |
| Синяя обводка у картинок | `chat` › a picture stands on its own |
| Окно контекста слишком большое, потом два окна сразу | `limits-context` › the context |
| Тень стрелки впритык к названию секции | `sidebar` › the shade under the arrow |
| Не видно вложенности тредов | `sidebar` › the tree of nested threads |
| Пустой угол и нет запуска у команд | `commands` › shell commands, Run; `unit/commands` |
| Цвета команд, палитры не различить на белом | `commands` › colours; `unit/theme` › palettes |
| Кнопки поля прыгают, когда вложен скриншот | `composer` › with something attached |
| Очередь: серый ящик под полем, пустое место слева, линии, вторая стрелка | `queue` › the queue, a message in the queue; `queue.phone` |
| Старый вид окна с датой отправки | `queue` › when to send; `queue.phone` › the time is changed in a sheet |
| Вставка тормозит | `composer` › pasting a word again and again; `unit/theme` › rules that keep typing fast |
| Лишний перенос после Cmd+A, Cmd+C, Cmd+V | `markdown-composer` › select all, copy and paste |
| Старый дизайн поиска | `palette`; `home.phone` › the search |
| Новый тред в секции не плюсом | `sidebar` › a new thread in a section is a plus |
| Имя в приветствии у всех | `unit/greetings` › the list, greet; `unit/server` › knows nobody's name; `unit/theme` › has nobody's name |
| Приветствие всегда одно и то же | `greeting` › opened again bb says something else, the line stays while bb is open |
| Приветствие можно выделить | `home-menus` › cannot be selected |
| Телефон: приветствие поверх интерфейса | `home.phone` › the home screen |
| Телефон: фильтры, белая область поверх треда | `home.phone` › the filters |
| Телефон: модель и контекст не открываются в треде | `thread.phone` › the sheet of the models, limits and context |
| Телефон: заминка при включении Ultracode | `thread.phone` › Ultracode reacts at once |
| Телефон: контекст слева, лимиты справа, старый круг | `thread.phone` › holds the model in the box |
| Цвет значков Claude и Codex | `home-menus` › settings of the look; `thread.phone` › the marks |
| Папка в шторке могла быть только одна, и новую не создать | `folders` › the first folder is made under More, the menu, dragging; `unit/folders` |
| Подложка папки мешает, когда весь день работаешь в ней | `folders` › have no ground at rest |
| Фильтры (All, Recent, Unread) зависели от чужого плагина | `filters`; `home.phone` › the filters; `unit/thread-groups` |
| Сайдбар прокручивается вбок | `folders` › nothing in the sidebar can be scrolled sideways, то же в `home.phone`; `filters` › a filtered list |
| Стрелка у папки не такая, как у секций | `folders` › the chevron stands and looks as that of a section |
| На телефоне лимиты видны только с клавиатурой, а пустое поле вырастает | `thread.phone` › shows the limits before one taps into it, grows with the message |
| Главная страница и шрифт чуть не такие, как в Claude: текст тоньше, поле выше, подсказка бледнее | `measures`: размеры, насыщенность и расстояния сняты со скриншотов Claude |
| На телефоне пустое поле на главной втрое выше, чем в треде | `home.phone` › has the message box of a thread |
| Опросник не как в Claude; без шапки, без чёрточек с этапами, без поля ввода рядом | `questions`; `questions.phone` |
| Большое поле закрывает чат, стрелка не должна быть всегда | `composer-fold`; `composer-fold.phone` |
| Скроллбар вылезает за рамку поля | `composer-fold` и `composer-fold.phone` › the scrollbar of a long message stays inside |
| Много текста на главной: страница прокручивается, поле уходит за край окна | `measures` › a very long message scrolls in its box, what a plugin puts below the box |
| Поле бесконечно прыгает между одной строкой и двумя | `markdown-composer` › a line that just does not fit; `composer` › whatever stands beside the text |
| Стрелка сворачивания вплотную к скроллбару | `composer-fold` › the arrow is there only while the box is taller |
| Опросник: галочка тоньше, чем в Claude, серая подложка у выбранных вариантов | `questions` › a chosen one of several has a bold check mark and no ground |
| Уведомление о сабтреде говорит одно и то же дважды, большой отчёт, три сабтреда одной цитатой, стрелка справа | `told`; `told.phone`; `unit/told` |
| «Working…» прижато к полю ввода | `chat` › at work the chat stands eight lines higher; `thread.phone` › four lines higher |
| Печатаешь, а поле ввода не активно, и текст пропадает | `type-anywhere` |
| Терминал под командой был отдельным плагином | `terminal`; `unit/terminal`: запуск в настоящих zsh и bash |
