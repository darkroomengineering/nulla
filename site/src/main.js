// Inlined and minified into index.html by build.ts; verify.ts enforces the 768 B budget.
{
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const icon = document.querySelector("[type*=svg]");
  const base = icon.href;
  const on = addEventListener;
  // The page uses system fonts and no images, so its height only changes on resize.
  // Only shown needs a start value; the rest are set before they are first read.
  let max;
  let shown = 0;
  let target;
  let current;
  let last;
  let frame;
  const measure = () => (max = document.documentElement.scrollHeight - innerHeight);

  // Favicon: the halves spread apart with progress through the page, up to 6 of 32 units
  // (3 px at tab size). Whole-unit steps land on device pixels, so every change shows.
  // A page that fits the window divides 0 by 0; the NaN falls back to the brand pose.
  const paint = (y) => {
    const d = reduced.matches ? 0 : Math.round((6 * y) / max) || 0;
    if (d !== shown) {
      shown = d;
      icon.href = base.replace("M15%203", `M15%20${3 - d}`).replace("M17%207", `M17%20${7 + d}`);
    }
  };

  // Lenis-style wheel scrolling: damp the window toward a wheel-driven target each frame
  // (lambda 6, Lenis's lerp 0.1 at 60 fps). Touch, keyboard, scrollbar and anchors stay native.
  // This is the page's only frame loop; it stops when the target is reached.
  const tick = (now) => {
    // A scroll we did not cause (keyboard, scrollbar, find-in-page) hands control back.
    if ((scrollY - current) ** 2 > 4) return paint(scrollY), (frame = 0);
    // The first frame can start before the wheel event, so dt may be slightly negative.
    current += (target - current) * (1 - Math.exp(Math.abs(now - last) * -0.006));
    last = now;
    if ((target - current) ** 2 < 1) current = target;
    // current stays a float: reading scrollY back would round away sub-pixel steps and stall.
    scrollTo(0, current);
    paint(current);
    frame = current === target ? 0 : requestAnimationFrame(tick);
  };

  on("resize", measure);
  // While the loop runs it paints from its own position; native scrolling paints here.
  on("scroll", () => frame || paint(scrollY));
  on(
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
      target = Math.min(max, Math.max(0, target + e.deltaY));
    },
    { passive: false },
  );
  measure();
  paint(scrollY);
}
