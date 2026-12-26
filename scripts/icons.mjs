/**
 * Redraws bb's icons inside themes/claude.css. Run: node scripts/icons.mjs
 *
 * bb renders an icon as <svg data-icon="Name" viewBox="0 0 24 24"><path>…</svg>.
 * The theme swaps the outline of the first path through the CSS `d` property
 * and hides the rest, so the new set is there on the first paint and costs no
 * script, no mask and no extra element. Safari before version 27 cannot do
 * that and gets the same shapes as masks.
 *
 * Shapes are drawn for this plugin. Settings, GitBranch and Link follow Lucide
 * (ISC licence, https://lucide.dev/license).
 */
import { readFileSync, writeFileSync } from "node:fs";

const circle = (cx, cy, r) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const dots = (r, ...points) => points.map(([x, y]) => circle(x, y, r)).join("");

const RING = circle(12, 12, 9.5);
const FRAME =
  "M5.5 4h13a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z";
const SQUARE =
  "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z";
const PAGE =
  "M7 2.5h6.4a2 2 0 0 1 1.4.6l4.1 4.1a2 2 0 0 1 .6 1.4V19a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 19V5A2.5 2.5 0 0 1 7 2.5zM13.5 2.7V7A1.5 1.5 0 0 0 15 8.5h4.3";
const FOLDER =
  "M5 4h4.2a2 2 0 0 1 1.5.7l1.5 1.7a1 1 0 0 0 .8.4H19a2.5 2.5 0 0 1 2.5 2.5v8.2A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 5 4z";
const BUBBLE =
  "M12 3a9.2 8.8 0 1 1-4 16.7L3 21l1.5-4.4A8.8 8.8 0 0 1 12 3z";
const PIN =
  "M14.7 3.2l6.1 6.1a1.3 1.3 0 0 1-.5 2.1l-3.6 1.3-.9 4.4a1.3 1.3 0 0 1-2.2.7L6.2 10.4a1.3 1.3 0 0 1 .7-2.2l4.4-.9 1.3-3.6a1.3 1.3 0 0 1 2.1-.5zM9.9 14.1l-7.1 7.1";
const EYE =
  "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" + circle(12, 12, 2.9);
const LENS = circle(10.5, 10.5, 7.8) + "M16.2 16.2l5.3 5.3";

const ICONS = {
  // Window and navigation
  Smartphone: "M8.5 2.5h7A2.5 2.5 0 0 1 18 5v14a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 6 19V5a2.5 2.5 0 0 1 2.5-2.5zM11 18h2",
  Bug: "M7 12.5a5 5 0 0 1 10 0v3a5 5 0 0 1-10 0zM12 12v8M8.8 8.2V7a3.2 3.2 0 0 1 6.4 0v1.2M8.5 2.5l1.6 1.8M15.5 2.5l-1.6 1.8M7 11 3.5 9M17 11l3.5-2M7 14H2.5M17 14h4.5M7.3 17l-3.6 2.2M16.7 17l3.6 2.2",
  PanelLeft: `${FRAME}M7 9v6`,
  PanelRight: `${FRAME}M17 9v6`,
  PanelBottom: `${FRAME}M9 16.2h6`,
  Columns2: `${FRAME}M12 4v16`,
  Rows2: `${FRAME}M2.5 12h19`,
  ChevronLeft: "M15.5 4.5 8 12l7.5 7.5",
  ChevronRight: "M9 5.5l6.5 6.5L9 18.5",
  ChevronDown: "M5.8 9.2 12 15.4l6.2-6.2",
  ChevronUp: "M5.8 14.8 12 8.6l6.2 6.2",
  ChevronsDown: "M6 6l6 6 6-6M6 12.5l6 6 6-6",
  ChevronsUp: "M6 18l6-6 6 6M6 11.5l6-6 6 6",
  ArrowUp: "M12 21V3.5M4.5 11 12 3.5l7.5 7.5",
  ArrowDown: "M12 3v17.5M4.5 13l7.5 7.5 7.5-7.5",
  ArrowLeft: "M21 12H3.5M11 4.5 3.5 12l7.5 7.5",
  ArrowRight: "M3 12h17.5M13 4.5l7.5 7.5-7.5 7.5",
  ArrowUpRight: "M5.5 18.5 18.5 5.5M8.5 5.5h10v10",
  ArrowTurnBackward: "M8 4 3 9l5 5M3 9h12.2a5.8 5.8 0 0 1 0 11.5H11",
  ArrowTurnForward: "M16 4l5 5-5 5M21 9H8.8a5.8 5.8 0 0 0 0 11.5H13",
  CornerDownLeft: "M20.5 4v6.5a4 4 0 0 1-4 4H4M9 9.5l-5 5 5 5",
  CornerDownRight: "M3.5 4v6.5a4 4 0 0 0 4 4H20M15 9.5l5 5-5 5",
  ExternalLink:
    "M14 3h7v7M21 3l-9.5 9.5M18.5 14v4.5A2.5 2.5 0 0 1 16 21H5.5A2.5 2.5 0 0 1 3 18.5V8a2.5 2.5 0 0 1 2.5-2.5H10",
  Maximize2: "M14.5 3H21v6.5M21 3l-7 7M9.5 21H3v-6.5M3 21l7-7",
  Minimize2: "M20.5 10H14V3.5M14 10l7-7M3.5 14H10v6.5M10 14l-7 7",
  MoreHorizontal: dots(0.75, [4.5, 12], [12, 12], [19.5, 12]),
  ListView: `${dots(0.55, [4, 5.5], [4, 12], [4, 18.5])}M9 5.5h12.5M9 12h12.5M9 18.5h12.5`,
  LayoutList: `${dots(0.55, [4, 5.5], [4, 12], [4, 18.5])}M9 5.5h12.5M9 12h12.5M9 18.5h12.5`,
  AlignLeft: "M3 6h18M3 12h12M3 18h15",
  Home: "M3 10.8 12 3l9 7.8V18a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18zM9.5 20.5V14h5v6.5",

  // Actions
  Plus: "M12 2.8v18.4M2.8 12h18.4",
  Minus: "M3 12h18",
  X: "M4.5 4.5l15 15M19.5 4.5l-15 15",
  ClosePluginPane: "M4.5 4.5l15 15M19.5 4.5l-15 15",
  CloseThreadPane: "M4.5 4.5l15 15M19.5 4.5l-15 15",
  Check: "M3.8 13.2 9.3 19 20.2 5",
  Search: LENS,
  ZoomIn: `${LENS}M10.5 7.3v6.4M7.3 10.5h6.4`,
  ZoomOut: `${LENS}M7.3 10.5h6.4`,
  Copy: "M4.6 2.5h9a2.1 2.1 0 0 1 2.1 2.1v9a2.1 2.1 0 0 1-2.1 2.1h-9a2.1 2.1 0 0 1-2.1-2.1v-9a2.1 2.1 0 0 1 2.1-2.1zM15.7 8.3h3.7a2.1 2.1 0 0 1 2.1 2.1v9a2.1 2.1 0 0 1-2.1 2.1h-9a2.1 2.1 0 0 1-2.1-2.1v-3.7",
  Edit: "M15.4 3.7a2.8 2.8 0 0 1 4 0l.9.9a2.8 2.8 0 0 1 0 4L9.1 19.8a3 3 0 0 1-1.3.8l-4.4 1.2a.9.9 0 0 1-1.1-1.1l1.2-4.4a3 3 0 0 1 .8-1.3z",
  EditFile:
    "M15.4 3.7a2.8 2.8 0 0 1 4 0l.9.9a2.8 2.8 0 0 1 0 4L9.1 19.8a3 3 0 0 1-1.3.8l-4.4 1.2a.9.9 0 0 1-1.1-1.1l1.2-4.4a3 3 0 0 1 .8-1.3z",
  Fork: "M2.5 12h8.2a2 2 0 0 0 1.4-.6L21 3.2M15.2 3h6v6M15 15.2l6 5.6M15.2 21h6v-6",
  Pin: PIN,
  PinOff: `${PIN}M3 3l18 18`,
  RotateCcw: "M3.2 3v6h6M3.6 9a9 9 0 1 1-.4 5.2",
  Repeat:
    "M17 2.5 21 6.5l-4 4M3 11.5v-1a4 4 0 0 1 4-4h14M7 21.5l-4-4 4-4M21 12.5v1a4 4 0 0 1-4 4H3",
  Trash2:
    "M3 6h18M8.5 6V4.6a2.1 2.1 0 0 1 2.1-2.1h2.8a2.1 2.1 0 0 1 2.1 2.1V6M5 6l.9 13.2a2.5 2.5 0 0 0 2.5 2.3h7.2a2.5 2.5 0 0 0 2.5-2.3L19 6M10 10.8v6M14 10.8v6",
  Archive: "M2.5 4h19v4.6h-19zM4.2 8.6v9A2.4 2.4 0 0 0 6.6 20h10.8a2.4 2.4 0 0 0 2.4-2.4v-9M9.5 12.6h5",
  Download: "M12 2.8v12.7M6 9.8l6 6 6-6M3 16.5V18a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-1.5",
  Paperclip:
    "M20.8 11.2l-8.7 8.7a5.6 5.6 0 0 1-7.9-7.9l9-9a3.7 3.7 0 0 1 5.3 5.3l-9 8.9a1.9 1.9 0 0 1-2.7-2.7l8.2-8.1",
  Play: "M6 4.7v14.6a1.5 1.5 0 0 0 2.3 1.3l11.6-7.3a1.5 1.5 0 0 0 0-2.6L8.3 3.4A1.5 1.5 0 0 0 6 4.7z",
  Pause: "M8 4v16M16 4v16",
  Mic: "M12 2.5A3.8 3.8 0 0 1 15.8 6.3v4.4a3.8 3.8 0 0 1-7.6 0V6.3A3.8 3.8 0 0 1 12 2.5zM4.5 11a7.5 7.5 0 0 0 15 0M12 18.5v3",
  Filter: "M2.8 5.5h18.4M6.3 12h11.4M10 18.5h4",
  FilterHorizontal: "M2.8 5.5h18.4M6.3 12h11.4M10 18.5h4",
  SlidersHorizontal: `M2.8 7.2h9.7M18.4 7.2h2.8M2.8 16.8h2.8M11.5 16.8h9.7${circle(15.4, 7.2, 2.9)}${circle(8.6, 16.8, 2.9)}`,
  TextWrap: "M3 5.5h18M3 12h14.8a3.3 3.3 0 0 1 0 6.5H13M15.8 15.7 13 18.5l2.8 2.8M3 18.5h5",
  Link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  Eye: EYE,
  EyeOff: `${EYE}M3.5 3.5l17 17`,

  // Things
  File: PAGE,
  FileText: `${PAGE}M8.3 13h7.4M8.3 17h4.6`,
  FileDiff: `${SQUARE}M12 6.8v5.6M9.2 9.6h5.6M9.2 16.2h5.6`,
  Code: "M7.2 7 2.3 12l4.9 5M16.8 7l4.9 5-4.9 5M14 4.5l-4 15",
  Terminal: `${FRAME}M6.8 9l3 3-3 3M12.5 15.2h4.7`,
  ComputerTerminal01: `${FRAME}M6.8 9l3 3-3 3M12.5 15.2h4.7`,
  Folder: FOLDER,
  Folder02: FOLDER,
  FolderOpen:
    "M2.5 17.5v-11A2.5 2.5 0 0 1 5 4h4.2a2 2 0 0 1 1.5.7l1.5 1.7a1 1 0 0 0 .8.4h5A2.5 2.5 0 0 1 20.5 9.3v1M2.5 17.5l2.2-5.7a2.4 2.4 0 0 1 2.3-1.5h13a1.8 1.8 0 0 1 1.6 2.5l-2 5.6a2.5 2.5 0 0 1-2.4 1.6H5a2.5 2.5 0 0 1-2.5-2.5z",
  FolderPlus: `${FOLDER}M12 10.3v6M9 13.3h6`,
  FolderGit: `${FOLDER}${circle(12, 12.4, 1.9)}M12 14.3V20`,
  Laptop:
    "M6.5 5h11a2 2 0 0 1 2 2v7.5h-15V7a2 2 0 0 1 2-2zM2.5 14.5h19v2.7a1.8 1.8 0 0 1-1.8 1.8H4.3a1.8 1.8 0 0 1-1.8-1.8z",
  Globe: `${RING}M2.5 12h19M12 2.5c2.6 2.6 4 5.9 4 9.5s-1.4 6.9-4 9.5c-2.6-2.6-4-5.9-4-9.5s1.4-6.9 4-9.5z`,
  Clock: `${RING}M12 6.5V12l3.6 1.8`,
  Calendar:
    "M5.5 4.5h13a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-10a3 3 0 0 1 3-3zM2.5 9.8h19M8 2.5v4M16 2.5v4",
  MessageSquare: BUBBLE,
  MessageSquarePlus: `${BUBBLE}M12 8.4v6.8M8.6 11.8h6.8`,
  MessageCirclePlus: `${BUBBLE}M12 8.4v6.8M8.6 11.8h6.8`,
  SideChat:
    "M17.6 7.6A7.7 7.7 0 1 0 4.6 15l-1.9 2.8h5.6M20.4 18.9l1.4 2.4h-5a4.9 4.9 0 1 1 3.6-2.4z",
  GitBranch: `M6 3v12${circle(18, 6, 3)}${circle(6, 18, 3)}M18 9a9 9 0 0 1-9 9`,
  Settings: `M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.5.3a2 2 0 0 1-2 0l-.1-.1a2 2 0 0 0-2.7.7l-.3.4a2 2 0 0 0 .8 2.7l.1.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.8l-.1.1a2 2 0 0 0-.8 2.7l.3.4a2 2 0 0 0 2.7.7l.1-.1a2 2 0 0 1 2 0l.5.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.5-.3a2 2 0 0 1 2 0l.1.1a2 2 0 0 0 2.7-.7l.3-.4a2 2 0 0 0-.8-2.7l-.1-.1a2 2 0 0 1-1-1.8v-.5a2 2 0 0 1 1-1.7l.1-.1a2 2 0 0 0 .8-2.7l-.3-.4a2 2 0 0 0-2.7-.7l-.1.1a2 2 0 0 1-2 0l-.5-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z${circle(12, 12, 3)}`,
  Plug02:
    "M8.6 6.4l9 9-1.9 1.9a5.7 5.7 0 0 1-8 0l-1-1a5.7 5.7 0 0 1 0-8zM11.2 8.6l5.3-5.3M15.4 12.8l5.3-5.3M7 17l-4.5 4.5",
  Zap: "M13.6 2.5 4 13.8h7.2l-.8 7.7L20 10.2h-7.2z",
  Lock: "M6.5 10.5h11A2.5 2.5 0 0 1 20 13v6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 19v-6a2.5 2.5 0 0 1 2.5-2.5zM7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5",
  UserRound: `${circle(12, 7.8, 4.8)}M3.5 21.2a8.6 8.6 0 0 1 17 0`,
  ChartColumn: "M3 3v15a3 3 0 0 0 3 3h15M8.5 16.5V12M13.2 16.5V7M18 16.5V10",

  // States
  Info: `${RING}M12 11v5.8M12 7.3v.1`,
  AlertCircle: `${RING}M12 7v6M12 16.7v.1`,
  AlertTriangle:
    "M10.2 3.9a2.1 2.1 0 0 1 3.6 0l7.8 13.5a2.1 2.1 0 0 1-1.8 3.1H4.2a2.1 2.1 0 0 1-1.8-3.1zM12 9v5M12 17v.1",
  CircleQuestion: `${RING}M9.2 9.4a2.9 2.9 0 0 1 5.6.8c0 2-2.8 2.4-2.8 4M12 17.2v.1`,
  CircleCheck: `${RING}M7.6 12.6l3.1 3.2 5.7-7`,
  CircleX: `${RING}M8.7 8.7l6.6 6.6M15.3 8.7l-6.6 6.6`,
  Loading: "M12 2.8A9.2 9.2 0 1 1 2.8 12",
  Spinner: "M12 2.8A9.2 9.2 0 1 1 2.8 12",
};

const asMask = (d) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;

const names = Object.keys(ICONS);
const list = names.map((name) => `[data-icon="${name}"]`).join(",");
const css = [
  "/* icons:start — generated by scripts/icons.mjs, do not edit by hand */",
  '@supports (d: path("M0 0")) {',
  `svg:is(${list}) > path:first-of-type {`,
  "  fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round;",
  "}",
  `svg:is(${list}) > :not(path:first-of-type) { display: none; }`,
  ...names.map((name) => `svg[data-icon="${name}"] > path { d: path("${ICONS[name]}"); }`),
  "}",
  '@supports not (d: path("M0 0")) {',
  `svg:is(${list}) { background: currentColor; mask: var(--cl-icon) center / 100% no-repeat; }`,
  `svg:is(${list}) > * { display: none; }`,
  ...names.map((name) => `svg[data-icon="${name}"] { --cl-icon: ${asMask(ICONS[name])}; }`),
  "}",
  "/* icons:end */",
].join("\n");

const file = new URL("../themes/claude.css", import.meta.url);
const theme = readFileSync(file, "utf8");
const block = /\/\* icons:start[\s\S]*icons:end \*\//;
writeFileSync(file, block.test(theme) ? theme.replace(block, () => css) : `${theme.trimEnd()}\n\n${css}\n`);
console.log(`${names.length} icons, ${css.length} bytes`);
