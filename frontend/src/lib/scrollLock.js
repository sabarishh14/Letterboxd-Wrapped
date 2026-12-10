// While something covers the page (the opening, the story, a sheet), the page under it doesn't
// scroll. Where scrollbars take room (Windows), hiding it would widen the page and move everything
// sideways, there and back, so its room is kept as padding instead. Things over things count up:
// the page scrolls again when the last of them goes.

let held = 0;

/** Stops the page scrolling; returns what starts it again (once, however often it's called). */
export function lockScroll() {
  if (held++ === 0) {
    const bar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--held === 0) {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    }
  };
}
