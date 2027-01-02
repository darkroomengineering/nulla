// Inlined and minified into index.html by build.ts; verify.ts enforces the 768 B budget.
{
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const doc = document;
  const icon = doc.querySelector("[type*=svg]");
  const base = icon.href;
  const on = addEventListener;
  const raf = requestAnimationFrame;
  const math = Math;
  let max;
  let shown = 0;
  let target;
  let current;
  let last;
  let frame;

  // Safari's rubber-band scroll can carry scrollY past either end of the page.
  const clamp = (y) => math.max(0, math.min(max, y));
  const paint = () => {
    const d = reduced.matches || max <= 0 ? 0 : math.round((6 * clamp(scrollY)) / max);
    if (d !== shown) {
      shown = d;
      icon.href = base.replace("M15%203", `M15%20${3 - d}`).replace("M17%207", `M17%20${7 + d}`);
    }
  };

  // Lenis-style wheel scrolling: damp the window toward a wheel-driven target each frame
  // (lambda 6, Lenis's lerp 0.1 at 60 fps). Touch, keyboard, scrollbar and anchors stay native.
  // This is the page's only frame loop; it stops when the target is reached.
  const tick = (now) => {
    // A native scroll or a change to reduced motion ends the wheel animation.
    if (reduced.matches || (scrollY - current) ** 2 > 4) return (frame = 0);
    // The first frame can start before the wheel event, so dt may be slightly negative.
    current += (target - current) * (1 - math.exp(math.abs(now - last) * -0.006));
    last = now;
    if ((target - current) ** 2 < 1) current = target;
    // current stays a float: reading scrollY back would round away sub-pixel steps and stall.
    scrollTo(0, current);
    frame = current === target ? 0 : raf(tick);
  };

  const measure = () => {
    max = doc.documentElement.scrollHeight - innerHeight;
    paint();
  };
  on("resize", measure);
  reduced.onchange = paint;
  on("scroll", paint);
  on(
    "wheel",
    (e) => {
      if (reduced.matches || e.ctrlKey || e.deltaX ** 2 > e.deltaY ** 2) return;
      e.preventDefault();
      if (!frame) {
        target = current = scrollY;
        last = e.timeStamp;
        frame = raf(tick);
      }
      // deltaMode is never read, so Firefox reports pixel deltas like every other engine.
      target = clamp(target + e.deltaY);
    },
    { passive: false },
  );
  measure();
  doc.fonts.ready.then(measure);
}
