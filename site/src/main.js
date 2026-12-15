// Inlined and minified into index.html by build.ts; verify.ts enforces the 768 B budget.
{
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const root = document.documentElement;

  // Favicon: the halves spread apart with progress through the page, up to 6 of 32 units
  // (3 px at tab size). Whole-unit steps land on device pixels, so every change shows.
  // Scroll events fire at most once per frame and are never cancelable, so the listener needs
  // no rAF queue or passive flag; unchanged steps return early.
  const icon = document.querySelector("[type*=svg]");
  const base = icon.href;
  let shown = 0;
  const paint = () => {
    const d = reduced.matches ? 0 : Math.round((6 * scrollY) / (root.scrollHeight - innerHeight));
    if (d === shown) return;
    shown = d;
    icon.href = base.replace("M15%203", `M15%20${3 - d}`).replace("M17%207", `M17%20${7 + d}`);
  };
  addEventListener("scroll", paint);
  paint();

  // Lenis-style wheel scrolling: damp the window toward a wheel-driven target each frame
  // (lambda 6, Lenis's lerp 0.1 at 60 fps). Touch, keyboard, scrollbar and anchors stay native.
  let target = 0;
  let current = 0;
  let last = 0;
  let frame = 0;
  const tick = (now) => {
    // A scroll we did not cause (keyboard, scrollbar, find-in-page) hands control back.
    if ((scrollY - current) ** 2 > 4) return (frame = 0);
    // The first frame can start before the wheel event, so dt may be slightly negative.
    current += (target - current) * (1 - Math.exp((-6 * Math.abs(now - last)) / 1e3));
    last = now;
    if ((target - current) ** 2 < 1) current = target;
    // current stays a float: reading scrollY back would round away sub-pixel steps and stall.
    scrollTo(0, current);
    frame = current === target ? 0 : requestAnimationFrame(tick);
  };
  addEventListener(
    "wheel",
    (e) => {
      if (reduced.matches || e.ctrlKey || e.deltaX ** 2 > e.deltaY ** 2) return;
      e.preventDefault();
      if (!frame) {
        target = current = scrollY;
        last = e.timeStamp;
        frame = requestAnimationFrame(tick);
      }
      // deltaMode is never read, so Firefox reports pixel deltas like every other engine.
      target = Math.min(root.scrollHeight - innerHeight, Math.max(0, target + e.deltaY));
    },
    { passive: false },
  );
}
