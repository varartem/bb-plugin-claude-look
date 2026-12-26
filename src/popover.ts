/** Puts an open popover beside its button, moved up as far as the window needs. On a phone app.css makes it a sheet. */
export function placeBeside(popover: HTMLElement | null, button: HTMLElement | null, gap = 6) {
  if (!popover || !button) return;
  const { top, right } = button.getBoundingClientRect();
  const zoom = popover.currentCSSZoom ?? 1;
  const highest = innerHeight - popover.offsetHeight * zoom - 8;
  popover.style.left = `${(right + gap) / zoom}px`;
  popover.style.top = `${Math.max(8, Math.min(top - 6, highest)) / zoom}px`;
}
