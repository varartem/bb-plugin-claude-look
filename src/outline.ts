/**
 * An outline beside an opened Markdown file: a dash per heading, the names on
 * hover, the section in view in blue. Built once per file from its headings;
 * an IntersectionObserver follows the reading position, so scrolling runs no
 * script of ours. The theme announces an opened file with a 1ms animation.
 */
const FILE_OPENED = "cl-md-opened";
const PATH_SHOWN = "cl-path-shown";
const SCROLLER = "[data-file-preview-scroll-container]";
/** More headings than this and only the two upper levels are listed. */
const MAX_HEADINGS = 40;

interface Outline {
  root: HTMLElement;
  stop: () => void;
}

function headingsOf(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(":scope > :is(h1, h2, h3)")];
  return all.length > MAX_HEADINGS ? all.filter((heading) => heading.tagName !== "H3") : all;
}

function buildOutline(root: HTMLElement): Outline {
  const nav = document.createElement("nav");
  nav.className = "cl-outline";
  nav.ariaLabel = "Outline";
  let positions: IntersectionObserver | undefined;

  function draw() {
    positions?.disconnect();
    const headings = headingsOf(root);
    nav.hidden = headings.length < 3;
    nav.replaceChildren();
    if (nav.hidden) return;

    const frame = document.createElement("div");
    const dashes = document.createElement("div");
    const names = document.createElement("div");
    dashes.className = "cl-outline-dashes";
    names.className = "cl-outline-names";
    dashes.style.setProperty("--cl-count", String(headings.length));
    for (const heading of headings) {
      const dash = document.createElement("i");
      const name = document.createElement("button");
      dash.dataset.level = name.dataset.level = heading.tagName.slice(1);
      name.type = "button";
      name.textContent = heading.textContent;
      name.onclick = () => heading.scrollIntoView({ block: "start" });
      dashes.append(dash);
      names.append(name);
    }
    frame.append(dashes, names);
    nav.append(frame);

    // A heading counts as read once it is near the top or above it.
    const passed = new Set<Element>();
    positions = new IntersectionObserver(
      (entries) => {
        for (const { target, boundingClientRect, rootBounds } of entries) {
          if (rootBounds && boundingClientRect.top < rootBounds.bottom) passed.add(target);
          else passed.delete(target);
        }
        const current = Math.max(0, headings.findLastIndex((heading) => passed.has(heading)));
        for (const list of [dashes, names]) {
          [...list.children].forEach((item, index) => item.toggleAttribute("data-active", index === current));
        }
      },
      { root: root.closest(SCROLLER), rootMargin: "0px 0px -85% 0px" },
    );
    for (const heading of headings) positions.observe(heading);
  }

  draw();
  root.parentElement?.append(nav);
  // The file may change on disk while it is open.
  const edits = new MutationObserver(draw);
  edits.observe(root, { childList: true });

  return {
    root,
    stop: () => {
      edits.disconnect();
      positions?.disconnect();
      nav.remove();
    },
  };
}

/** Greys the folders of a path without touching bb's text. */
function markFolders() {
  const ranges: Range[] = [];
  for (const path of document.querySelectorAll(`${SCROLLER} [aria-label="Copy file path"] span`)) {
    const text = path.firstChild;
    const end = text?.nodeValue?.lastIndexOf("/") ?? -1;
    if (!text || end < 0) continue;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, end + 1);
    ranges.push(range);
  }
  CSS.highlights?.set("cl-folder", new Highlight(...ranges));
}

export function watchFiles(signal: AbortSignal): () => void {
  let outlines: Outline[] = [];

  function open(root: HTMLElement) {
    outlines = outlines.filter((outline) => {
      const alive = outline.root.isConnected && outline.root !== root;
      if (!alive) outline.stop();
      return alive;
    });
    outlines.push(buildOutline(root));
  }

  // A file that was open before the plugin loaded has had its animation.
  for (const root of document.querySelectorAll<HTMLElement>(`${SCROLLER} [data-markdown-preview]`)) {
    if (getComputedStyle(root).animationName === FILE_OPENED) open(root);
  }
  markFolders();

  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName === PATH_SHOWN) return markFolders();
      if (event.animationName === FILE_OPENED) open(event.target as HTMLElement);
    },
    { capture: true, signal },
  );

  return () => {
    for (const outline of outlines) outline.stop();
    CSS.highlights?.delete("cl-folder");
  };
}
