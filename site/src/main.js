// Inlined and minified into index.html by build.ts; verify.ts enforces the 768 B budget.
{
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");

  // Favicon: the halves spread apart with progress through the page, up to 6 of 32 units
  // (3 px at tab size). Whole-unit steps land on device pixels, so every change shows.
  // Scroll events fire at most once per frame and are never cancelable, so the listener needs
  // no rAF queue or passive flag; unchanged steps return early.
  const icon = document.querySelector("[type*=svg]");
  const base = icon.href;
  let shown = 0;
  const paint = () => {
    const d = reduced.matches ? 0 : Math.round((6 * scrollY) / (document.documentElement.scrollHeight - innerHeight));
    if (d === shown) return;
    shown = d;
    icon.href = base.replace("M15%203", `M15%20${3 - d}`).replace("M17%207", `M17%20${7 + d}`);
  };
  addEventListener("scroll", paint);
  paint();

}
