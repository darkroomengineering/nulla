#!/usr/bin/env bun
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { deflateSync, gzipSync } from "node:zlib";

const SITE_DIR = resolve(import.meta.dir);
const SRC_DIR = resolve(SITE_DIR, "src");
const DIST_DIR = resolve(SITE_DIR, "dist");

const SITE_ORIGIN = (process.env.NULLA_SITE_ORIGIN || "https://nulla.run").replace(/\/+$/, "");
const REPO_URL = "https://github.com/darkroomengineering/nulla";
const DARKROOM_URL = "https://darkroom.engineering";

const AXIOMS: readonly string[] = [
  "No framework, library, or third-party UI runtime ships to web visitors.",
  "No webview wrapper or cross-platform UI runtime ships in a native app.",
  "Every claim about speed, accessibility, or visual parity carries a measurement.",
  "Accessibility meets WCAG 2.2 AA on web and each platform's assistive guidelines on native.",
  "Code never detects or special-cases a test, and no secret ever leaks.",
  "Client codebases stay the client's.",
  "Takeovers preserve 1:1 visual and behavioral parity while regenerating everything beneath.",
];

function writeOut(relPath: string, content: string | Uint8Array): void {
  const full = resolve(DIST_DIR, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function buildOgPng(): Uint8Array {
  const w = 1200;
  const h = 630;
  const stride = 1 + w * 4;
  const raw = new Uint8Array(h * stride);

  for (let y = 0; y < h; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const off = row + 1 + x * 4;
      let r = 10;
      let g = 11;
      let b = 12;

      const inX = x >= 64 && x <= w - 65;
      const inY = y >= 64 && y <= h - 65;
      if (((x === 64 || x === w - 65) && inY) || ((y === 64 || y === h - 65) && inX)) {
        r = 48;
        g = 50;
        b = 54;
      }

      const tickTL = (x >= 52 && x <= 76 && y === 64) || (y >= 52 && y <= 76 && x === 64);
      const tickBR = (x >= w - 77 && x <= w - 53 && y === h - 65) || (y >= h - 77 && y <= h - 53 && x === w - 65);
      const signalSq = x >= 590 && x <= 610 && y >= 305 && y <= 325;
      if (tickTL || tickBR || signalSq) {
        r = 255;
        g = 77;
        b = 26;
      }

      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = 255;
    }
  }

  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w, false);
  v.setUint32(4, h, false);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(raw, { level: 9 })), pngChunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((acc, p) => acc + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function words(tokens: readonly { text: string; em?: boolean; dot?: boolean }[], startMs: number, stepMs = 85): string {
  return tokens
    .map((t, i) => {
      const inner = t.em ? `<em>${t.text}</em>` : t.text;
      const tail = t.dot ? '<span class="dot">.</span>' : "";
      return `<span class="w" style="--d:${startMs + i * stepMs}ms">${inner}${tail}</span>`;
    })
    .join(" ");
}

function buildHomeHtml(minifiedCss: string, transferGzipLabel: string): string {
  const description = "Code is cheap to write. Expensive to run. Nulla is Darkroom Engineering's philosophy for software built without excess.";
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#org`,
        name: "Darkroom Engineering",
        url: DARKROOM_URL,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_ORIGIN}/#website`,
        name: "Nulla",
        url: `${SITE_ORIGIN}/`,
        description,
        publisher: { "@id": `${SITE_ORIGIN}/#org` },
      },
    ],
  };

  const p1 = words(
    [
      { text: "Code" },
      { text: "is" },
      { text: "cheap", em: true },
      { text: "to", em: true },
      { text: "write", em: true, dot: true },
    ],
    40,
  );
  const p2 = words(
    [
      { text: "Expensive", em: true },
      { text: "to", em: true },
      { text: "run", em: true, dot: true },
    ],
    620,
  );
  const p3 = words(
    [
      { text: "Nothing" },
      { text: "ships" },
      { text: "that" },
      { text: "doesn't" },
      { text: "earn" },
      { text: "its" },
      { text: "cycles." },
    ],
    1020,
    55,
  );

  const axiomsHtml = AXIOMS.map((line) => `<li>${line}</li>`).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Nulla</title>
  <meta name="description" content="${description}">
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f4f3ee">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0b0c">
  <link rel="canonical" href="${SITE_ORIGIN}/">
  <link rel="alternate" type="text/markdown" href="/index.md">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="manifest" href="/manifest.webmanifest">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Nulla">
  <meta property="og:title" content="Nulla">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${SITE_ORIGIN}/">
  <meta property="og:image" content="${SITE_ORIGIN}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Nulla">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${SITE_ORIGIN}/og.png">
  <style>${minifiedCss}</style>
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body>
  <a class="skip-link" href="#manifesto">Skip to manifesto</a>
  <main>
    <section class="stage" aria-label="Nulla thesis">
      <header class="top-bar">
        <a class="wordmark" href="/" aria-label="Nulla">
          <span>NULLA</span><span class="slash" aria-hidden="true">/</span><span class="zero" aria-hidden="true">00</span>
        </a>
        <a class="studio-link" href="${DARKROOM_URL}" rel="noopener noreferrer">Darkroom</a>
      </header>

      <h1 class="sr-only">Nulla. Code is cheap to write. Expensive to run. Nothing ships that doesn't earn its cycles.</h1>
      <div class="thesis" aria-hidden="true">
        <p class="phrase phrase-1">${p1}</p>
        <p class="phrase phrase-2">${p2}</p>
        <p class="phrase phrase-3">${p3}</p>
      </div>

      <div class="stage-foot">
        <a class="scroll-cue" href="#manifesto">
          <span class="cal-sq" aria-hidden="true"></span>
          <span>Read ↓</span>
        </a>
        <span>0 B JS · 1 Request</span>
      </div>
    </section>

    <section id="manifesto" class="sheet" aria-labelledby="manifesto-label">
      <div class="sheet-col">
        <div class="letter">
          <p id="manifesto-label" class="label">00 / Subtraction</p>
          <p>For twenty years, software optimized for the cost of writing it. Frameworks, abstraction layers, shared runtimes — all built to save human keystrokes.</p>
          <p><strong>That trade is over.</strong> Writing code is now nearly free. Running it is not.</p>
          <p>Every instruction a device executes still costs battery, latency, heat, and attention. So we subtracted.</p>
          <p><strong>Nulla</strong> is how Darkroom builds software when agents own the code: the lowest-level APIs each platform offers, zero frameworks shipped to visitors, zero cross-platform wrappers on native, and every claim backed by real hardware.</p>
          <p>Web. Apple. Windows. Android. TV. Backend. No compromises between them. No common denominator.</p>
          <p><strong>Nothing unnecessary remains.</strong></p>
        </div>

        <div class="axioms-wrap">
          <p class="label">01 / Seven lines</p>
          <ol class="axioms">${axiomsHtml}</ol>
        </div>
      </div>
    </section>

    <footer class="colophon-outer">
      <div class="colophon">
        <dl class="colophon-specs" aria-label="Page build telemetry">
          <div><dt>Frameworks</dt><dd>0</dd></div>
          <div><dt>JavaScript</dt><dd>0 B</dd></div>
          <div><dt>Transfer</dt><dd>${transferGzipLabel}</dd></div>
          <div><dt>Requests</dt><dd>1</dd></div>
        </dl>
        <nav class="colophon-links" aria-label="Links">
          <a class="inquire" href="${DARKROOM_URL}" rel="noopener noreferrer">Work with Darkroom →</a>
          <a href="${REPO_URL}" rel="noopener noreferrer">GitHub</a>
          <a href="/llms.txt">/llms.txt</a>
        </nav>
      </div>
    </footer>
  </main>
</body>
</html>
`;
}

function build404Html(minifiedCss: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>404 — Nulla</title>
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f4f3ee">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0b0c">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <style>${minifiedCss}</style>
</head>
<body>
  <main class="not-found">
    <header class="top-bar">
      <a class="wordmark" href="/" aria-label="Nulla">
        <span>NULLA</span><span class="slash" aria-hidden="true">/</span><span class="zero" aria-hidden="true">00</span>
      </a>
      <a class="studio-link" href="${DARKROOM_URL}" rel="noopener noreferrer">Darkroom</a>
    </header>
    <div class="not-found-body">
      <p class="label">404</p>
      <h1>Nothing here.</h1>
      <p><a href="/">Return to Nulla</a> or read <a href="/llms.txt">/llms.txt</a>.</p>
    </div>
    <div class="stage-foot"><span>0 B JS</span><span>${SITE_ORIGIN}</span></div>
  </main>
</body>
</html>
`;
}

async function main() {
  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(DIST_DIR, { recursive: true });

  const cssBuild = await Bun.build({
    entrypoints: [resolve(SRC_DIR, "styles.css")],
    minify: true,
  });
  if (!cssBuild.success) throw new Error("CSS minification failed");
  const minifiedCss = (await cssBuild.outputs[0].text()).trim();

  // Two-pass build so the colophon displays the exact gzip transfer size of index.html itself
  const draftHtml = buildHomeHtml(minifiedCss, "0.0 KB");
  const exactKb = (gzipSync(draftHtml).byteLength / 1024).toFixed(1);
  const finalHtml = buildHomeHtml(minifiedCss, `${exactKb} KB`);
  const finalGzipBytes = gzipSync(finalHtml).byteLength;

  writeOut("index.html", finalHtml);
  writeOut("404.html", build404Html(minifiedCss));

  const readmeMd = readFileSync(resolve(SITE_DIR, "..", "README.md"), "utf8");
  writeOut("index.md", readmeMd);
  writeOut("llms.txt", readmeMd);
  writeOut(
    "404.md",
    `# 404 — Nothing here\n\n- [Nulla](${SITE_ORIGIN}/)\n- [llms.txt](${SITE_ORIGIN}/llms.txt)\n`,
  );

  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0a0b0c"/><rect x="8" y="8" width="48" height="48" fill="none" stroke="#f0efe9" stroke-opacity="0.24" stroke-width="1.5"/><rect x="8" y="8" width="10" height="4" fill="#ff4d1a"/><text x="32" y="41" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="24" font-weight="700" fill="#f0efe9">00</text></svg>\n`;
  writeOut("favicon.svg", faviconSvg);
  writeOut("og.png", buildOgPng());
  writeOut(
    "manifest.webmanifest",
    JSON.stringify(
      {
        name: "Nulla",
        short_name: "Nulla",
        description: "Code is cheap to write. Expensive to run.",
        start_url: "/",
        display: "standalone",
        background_color: "#0a0b0c",
        theme_color: "#0a0b0c",
        icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      null,
      2,
    ) + "\n",
  );
  writeOut(
    "robots.txt",
    [
      "User-agent: *",
      "Allow: /",
      "",
      "User-agent: OAI-SearchBot",
      "Allow: /",
      "",
      "User-agent: ClaudeBot",
      "Allow: /",
      "",
      "User-agent: PerplexityBot",
      "Allow: /",
      "",
      `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
      "",
    ].join("\n"),
  );
  const lastmod = new Date().toISOString().slice(0, 10);
  writeOut(
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE_ORIGIN}/</loc><lastmod>${lastmod}</lastmod></url>\n</urlset>\n`,
  );

  console.log(
    `Built Nulla manifesto -> ${DIST_DIR}\n` +
      `  index.html: ${(Buffer.byteLength(finalHtml) / 1024).toFixed(1)} KB raw / ${(finalGzipBytes / 1024).toFixed(2)} KB gzip\n` +
      `  shipped JS: 0 B\n` +
      `  document requests: 1`,
  );
}

await main();
