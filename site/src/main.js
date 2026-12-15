// Inlined and minified into index.html by build.ts; verify.ts enforces the 768 B budget.
// Benchmark base: the live page with native wheel scrolling. Same favicon behaviour, no wheel listener.
{
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const icon = document.querySelector("[type*=svg]");
  const base = icon.href;
  const on = addEventListener;
  let max;
  let shown = 0;
  const measure = () => (max = document.documentElement.scrollHeight - innerHeight);

  const paint = (y) => {
    const d = reduced.matches ? 0 : Math.round((6 * y) / max) || 0;
    if (d !== shown) {
      shown = d;
      icon.href = base.replace("M15%203", `M15%20${3 - d}`).replace("M17%207", `M17%20${7 + d}`);
    }
  };

  on("resize", measure);
  on("scroll", () => paint(scrollY));
  measure();
  paint(scrollY);
}
