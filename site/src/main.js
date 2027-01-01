// Inlined and minified into index.html by build.ts; verify.ts enforces the 768 B budget.
{
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const icon = document.querySelector("[type*=svg]");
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

  // The favicon halves separate by up to 6 of 32 units as the page scrolls.
  // A page that fits the window divides 0 by 0; the NaN falls back to the brand pose.
  const paint = () => {
    const d = reduced.matches ? 0 : math.round((6 * scrollY) / max) || 0;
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
    max = document.documentElement.scrollHeight - innerHeight;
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
      target = math.min(max, math.max(0, target + e.deltaY));
    },
    { passive: false },
  );
  measure();
  document.fonts.ready.then(measure);
}
