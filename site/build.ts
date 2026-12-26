#!/usr/bin/env bun
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { deflateSync, gzipSync } from "node:zlib";
import { fontFaceCss, pageChars } from "./fonts.ts";

const SITE_DIR = resolve(import.meta.dir);
const SRC_DIR = resolve(SITE_DIR, "src");
const DIST_DIR = resolve(SITE_DIR, "dist");

const SITE_ORIGIN = (process.env.NULLA_SITE_ORIGIN || "https://nulla.run").replace(/\/+$/, "");
const REPO_URL = "https://github.com/darkroomengineering/nulla";
const DARKROOM_URL = "https://darkroom.engineering";

const TITLE = "Nulla — The weight of code";
const DESCRIPTION =
  "Code is cheap to write. Expensive to run. Nulla is how Darkroom Engineering builds software directly for the machine it runs on.";
const OG_IMAGE_ALT = "Two ivory semicircles, slightly displaced against a dark background.";
// IndexNow keys are public by design: search engines fetch /<key>.txt to confirm site ownership.
const INDEXNOW_KEY = "50e395f735686bc2aa247147d8476186";

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<rect width="32" height="32" rx="7" fill="#121310"/>' +
  '<path fill="#f3efe5" d="M15 3a11 11 0 0 0 0 22Z"/>' +
  '<path fill="#f3efe5" d="M17 7a11 11 0 0 1 0 22Z"/>' +
  "</svg>";


const AXIOMS: readonly string[] = [
  "No framework, library or third-party UI runtime ships to a web visitor.",
  "Native apps ship without webview wrappers or cross-platform UI runtimes.",
  "Every claim about speed, accessibility or visual parity comes with a measurement.",
  "Websites meet WCAG 2.2 AA. Native apps meet their platform\u2019s accessibility guidelines.",
  "Code never detects or special-cases a test. Secrets never leak.",
  "The client\u2019s code belongs to the client.",
  "When we take over a product, we preserve exactly how it looks and behaves while rebuilding everything underneath.",
];

// The sitemap's lastmod is the commit date of the last change to published content, so the same
// commit always builds the same bytes. Without git history the element is omitted, never guessed.
function contentLastmod(): string | undefined {
  for (const args of [["--", "README.md", "site"], []]) {
    const out = Bun.spawnSync(["git", "log", "-1", "--format=%cs", ...args], { cwd: resolve(SITE_DIR, "..") });
    const date = out.success ? out.stdout.toString().trim() : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  }
  console.warn("sitemap.xml: no git history, omitting lastmod");
  return undefined;
}

function writeOut(relPath: string, content: string | Uint8Array): void {
  const full = resolve(DIST_DIR, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, Bun.hash.crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function encodePng(w: number, h: number, raw: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w, false);
  v.setUint32(4, h, false);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((acc, p) => acc + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function insideRoundedTile(u: number, v: number, radius: number): boolean {
  const cx = Math.min(Math.max(u, radius), 32 - radius);
  const cy = Math.min(Math.max(v, radius), 32 - radius);
  return (u - cx) ** 2 + (v - cy) ** 2 <= radius ** 2;
}

function buildIconPng(size: number, rounded: boolean): Uint8Array {
  const stride = 1 + size * 4;
  const raw = new Uint8Array(size * stride);
  const r = rounded ? 11 : 9.6;
  const xLeft = rounded ? 15 : 15.64;
  const xRight = rounded ? 17 : 16.36;
  const yLeft = rounded ? 14 : 14.8;
  const yRight = rounded ? 18 : 17.2;
  const rSq = r * r;

  for (let y = 0; y < size; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      let tileHits = 0;
      let markHits = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const u = ((x + (sx + 0.5) / 4) / size) * 32;
          const v = ((y + (sy + 0.5) / 4) / size) * 32;
          if (!rounded || insideRoundedTile(u, v, 7)) {
            tileHits++;
            const left = u <= xLeft && (u - xLeft) ** 2 + (v - yLeft) ** 2 <= rSq;
            const right = u >= xRight && (u - xRight) ** 2 + (v - yRight) ** 2 <= rSq;
            if (left || right) markHits++;
          }
        }
      }

      const off = row + 1 + x * 4;
      if (tileHits === 0) {
        raw[off] = 0;
        raw[off + 1] = 0;
        raw[off + 2] = 0;
        raw[off + 3] = 0;
      } else {
        const f = markHits / tileHits;
        raw[off] = Math.round(18 + (243 - 18) * f);
        raw[off + 1] = Math.round(19 + (239 - 19) * f);
        raw[off + 2] = Math.round(16 + (229 - 16) * f);
        raw[off + 3] = Math.round((tileHits / 16) * 255);
      }
    }
  }

  return encodePng(size, size, raw);
}

function buildFaviconIco(frames: readonly { size: number; png: Uint8Array }[]): Uint8Array {
  const headerSize = 6 + frames.length * 16;
  const totalSize = headerSize + frames.reduce((acc, f) => acc + f.png.byteLength, 0);
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, frames.length, true);

  let dataOffset = headerSize;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const dir = 6 + i * 16;
    out[dir] = frame.size >= 256 ? 0 : frame.size;
    out[dir + 1] = frame.size >= 256 ? 0 : frame.size;
    out[dir + 2] = 0;
    out[dir + 3] = 0;
    view.setUint16(dir + 4, 1, true);
    view.setUint16(dir + 6, 32, true);
    view.setUint32(dir + 8, frame.png.byteLength, true);
    view.setUint32(dir + 12, dataOffset, true);
    out.set(frame.png, dataOffset);
    dataOffset += frame.png.byteLength;
  }

  return out;
}

const OG_MARK_LEFT_X = 595.5;
const OG_MARK_LEFT_Y = 297;
const OG_MARK_RIGHT_X = 604.5;
const OG_MARK_RIGHT_Y = 333;
const OG_MARK_R = 144;
const OG_MARK_R_SQ = OG_MARK_R * OG_MARK_R;

function insideMark(x: number, y: number): boolean {
  const left = x <= OG_MARK_LEFT_X && (x - OG_MARK_LEFT_X) ** 2 + (y - OG_MARK_LEFT_Y) ** 2 <= OG_MARK_R_SQ;
  const right = x >= OG_MARK_RIGHT_X && (x - OG_MARK_RIGHT_X) ** 2 + (y - OG_MARK_RIGHT_Y) ** 2 <= OG_MARK_R_SQ;
  return left || right;
}

function buildOgPng(): Uint8Array {
  const w = 1200;
  const h = 630;
  const stride = 1 + w * 4;
  const raw = new Uint8Array(h * stride);

  const bgRow = new Uint8Array(stride);
  bgRow[0] = 0;
  for (let x = 0; x < w; x++) {
    const off = 1 + x * 4;
    bgRow[off] = 18;
    bgRow[off + 1] = 19;
    bgRow[off + 2] = 16;
    bgRow[off + 3] = 255;
  }
  for (let y = 0; y < h; y++) {
    raw.set(bgRow, y * stride);
  }

  const x0 = Math.floor(OG_MARK_LEFT_X - OG_MARK_R);
  const x1 = Math.ceil(OG_MARK_RIGHT_X + OG_MARK_R);
  const y0 = Math.floor(OG_MARK_LEFT_Y - OG_MARK_R);
  const y1 = Math.ceil(OG_MARK_RIGHT_Y + OG_MARK_R);

  for (let y = y0; y < y1; y++) {
    const row = y * stride;
    for (let x = x0; x < x1; x++) {
      let covered = 0;
      for (let sy = 0; sy < 4; sy++) {
        const py = y + (sy + 0.5) / 4;
        for (let sx = 0; sx < 4; sx++) {
          if (insideMark(x + (sx + 0.5) / 4, py)) {
            covered++;
          }
        }
      }

      if (covered > 0) {
        const a = covered / 16;
        const off = row + 1 + x * 4;
        raw[off] = Math.round(18 + (243 - 18) * a);
        raw[off + 1] = Math.round(19 + (239 - 19) * a);
        raw[off + 2] = Math.round(16 + (229 - 16) * a);
      }
    }
  }

  return encodePng(w, h, raw);
}

function buildHomeHtml(
  minifiedCss: string,
  iconPngHref: string,
  iconSvgHref: string,
  transferGzipLabel: string,
  inlineJs: string,
): string {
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
        description: DESCRIPTION,
        publisher: { "@id": `${SITE_ORIGIN}/#org` },
      },
    ],
  };

  const axiomsHtml = AXIOMS.map(
    (line, i) => `<li><span class="index" aria-hidden="true">${i + 1}</span><span>${line}</span></li>`,
  ).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${TITLE}</title>
  <meta name="description" content="${DESCRIPTION}">
  <meta name="theme-color" content="#121310">
  <link rel="canonical" href="${SITE_ORIGIN}/">
  <link rel="alternate" type="text/markdown" href="/index.md">
  <link rel="icon" type="image/png" sizes="32x32" href="${iconPngHref}">
  <link rel="icon" type="image/svg+xml" href="${iconSvgHref}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Nulla">
  <meta property="og:title" content="${TITLE}">
  <meta property="og:description" content="${DESCRIPTION}">
  <meta property="og:url" content="${SITE_ORIGIN}/">
  <meta property="og:image" content="${SITE_ORIGIN}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${OG_IMAGE_ALT}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${TITLE}">
  <meta name="twitter:description" content="${DESCRIPTION}">
  <meta name="twitter:image" content="${SITE_ORIGIN}/og.png">
  <meta name="twitter:image:alt" content="${OG_IMAGE_ALT}">
  <style>${minifiedCss}</style>
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body>
  <a class="skip-link" href="#manifesto">Skip to essay</a>

  <main>
    <section class="stage" aria-labelledby="title">
      <a class="wordmark" href="/" aria-label="Nulla home">Nulla</a>

      <div class="cover">
        <div class="mark" aria-hidden="true"></div>
        <h1 id="title">The weight of code.</h1>
      </div>

      <a class="read" href="#manifesto">Read <span aria-hidden="true">↓</span></a>
    </section>

    <section class="essay column" aria-labelledby="manifesto">
      <h2 id="manifesto" tabindex="-1">Code is cheap to write.<br>Expensive to run.</h2>
      <p>You can feel the cost<br>in the warmth of a phone,<br>the pause between a touch<br>and its answer,<br>and the last hour of a battery.</p>
      <p>For years, we built tools<br>to save ourselves the trouble<br>of writing software.<br>We passed that trouble<br>to everyone who used it.</p>
      <p>Now an agent<br>can write in seconds<br>what once took us days.<br>The machine in your hand<br>still has to run it.</p>
      <p>Nulla is how we build software<br>at Darkroom Engineering.</p>
      <p>We start with what the platform<br>already ships.<br>Work we can finish ahead of time<br>never runs on your device.</p>
      <p>A website, an app,<br>a television, and a server<br>do not work the same way,<br>so we build each one separately.</p>
    </section>

    <section class="lines column" aria-labelledby="seven-lines">
      <h2 id="seven-lines">Seven lines</h2>
      <ol class="axioms" role="list">${axiomsHtml}</ol>
    </section>
  </main>

  <footer class="colophon column">
    <div class="mark" aria-hidden="true"></div>
    <p>Nulla is a work of <a href="${DARKROOM_URL}">Darkroom Engineering</a>.</p>
    <p class="specs">This page uses web standards and no frameworks.<br>One request. ${transferGzipLabel} compressed.</p>
    <nav aria-label="Resources">
      <a href="${REPO_URL}">Source</a>
      <a href="/index.md">Markdown</a>
      <a href="/llms.txt">llms.txt</a>
    </nav>
  </footer>
  <script>${inlineJs}</script>
</body>
</html>
`;
}

function build404Html(minifiedCss: string, iconPngHref: string, iconSvgHref: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>404 — Nulla</title>
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="#121310">
  <link rel="icon" type="image/png" sizes="32x32" href="${iconPngHref}">
  <link rel="icon" type="image/svg+xml" href="${iconSvgHref}">
  <style>${minifiedCss}</style>
</head>
<body>
  <main>
    <section class="stage not-found" aria-labelledby="title">
      <a class="wordmark" href="/" aria-label="Nulla home">Nulla</a>

      <div class="cover">
        <div class="mark" aria-hidden="true"></div>
        <div class="message">
          <p class="status">404</p>
          <h1 id="title">Nothing here.</h1>
        </div>
      </div>

      <a class="return" href="/">Return to Nulla</a>
    </section>
  </main>
</body>
</html>
`;
}

async function main() {
  // Both Markdown endpoints publish the README verbatim.
  const readmeMd = readFileSync(resolve(SITE_DIR, "..", "README.md"), "utf8");
  const headings = readmeMd.match(/^#+ .+$/gm) ?? [];
  if (headings.join("\n") !== "# Nulla\n## Three principles\n## Seven lines") {
    throw new Error("Review README sections before publishing the public manifesto");
  }

  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(DIST_DIR, { recursive: true });

  const cssBuild = await Bun.build({
    entrypoints: [resolve(SRC_DIR, "styles.css")],
    minify: true,
  });
  if (!cssBuild.success) throw new Error("CSS minification failed");
  const minifiedCss = (await cssBuild.outputs[0].text()).trim();

  const jsBuild = await Bun.build({
    entrypoints: [resolve(SRC_DIR, "main.js")],
    minify: true,
  });
  if (!jsBuild.success) throw new Error("JS minification failed");
  const inlineJs = (await jsBuild.outputs[0].text()).trim();

  const icon16Png = buildIconPng(16, true);
  const icon32Png = buildIconPng(32, true);
  const appleTouchPng = buildIconPng(180, false);
  const iconPngHref = `data:image/png;base64,${Buffer.from(icon32Png).toString("base64")}`;
  const iconSvgHref = `data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}`;

  // Text does not depend on the CSS, so a first render gives the characters the fonts must cover.
  const usedChars = new Set([
    ...pageChars(buildHomeHtml(minifiedCss, iconPngHref, iconSvgHref, "0.0 KB", inlineJs)),
    ...pageChars(build404Html(minifiedCss, iconPngHref, iconSvgHref)),
  ]);
  const css = fontFaceCss(usedChars) + minifiedCss;

  let transferGzipLabel = "0.0 KB";
  let finalHtml = "";
  let finalGzipBytes = 0;
  let stabilized = false;

  for (let i = 0; i < 5; i++) {
    finalHtml = buildHomeHtml(css, iconPngHref, iconSvgHref, transferGzipLabel, inlineJs);
    finalGzipBytes = gzipSync(finalHtml).byteLength;
    const nextLabel = `${(finalGzipBytes / 1000).toFixed(1)} KB`;
    if (nextLabel === transferGzipLabel) {
      stabilized = true;
      break;
    }
    transferGzipLabel = nextLabel;
  }

  if (!stabilized) {
    throw new Error(`Homepage gzip transfer label failed to stabilize (last: ${transferGzipLabel})`);
  }

  const rawBytes = Buffer.byteLength(finalHtml);

  writeOut("index.html", finalHtml);
  writeOut("404.html", build404Html(css, iconPngHref, iconSvgHref));

  writeOut("index.md", readmeMd);
  writeOut("llms.txt", readmeMd);
  // The manifesto is one page, so the full-text file and the index carry the same document.
  writeOut("llms-full.txt", readmeMd);
  writeOut(
    "404.md",
    `# 404 — Nothing here\n\n- [Nulla](${SITE_ORIGIN}/)\n- [llms.txt](${SITE_ORIGIN}/llms.txt)\n- [llms-full.txt](${SITE_ORIGIN}/llms-full.txt)\n`,
  );
  writeOut(`${INDEXNOW_KEY}.txt`, INDEXNOW_KEY);

  writeOut(
    "favicon.ico",
    buildFaviconIco([
      { size: 16, png: icon16Png },
      { size: 32, png: icon32Png },
    ]),
  );
  writeOut("apple-touch-icon.png", appleTouchPng);
  writeOut("og.png", buildOgPng());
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
  const lastmod = contentLastmod();
  const lastmodXml = lastmod ? `<lastmod>${lastmod}</lastmod>` : "";
  writeOut(
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE_ORIGIN}/</loc>${lastmodXml}</url>\n</urlset>\n`,
  );

  const jsBytes = Buffer.byteLength(inlineJs);
  console.log(
    `Built Nulla manifesto -> ${DIST_DIR}\n` +
      `  index.html: ${rawBytes} B (${(rawBytes / 1000).toFixed(1)} KB) raw / ${finalGzipBytes} B (${transferGzipLabel}) gzip\n` +
      `  shipped JS: ${jsBytes} B inline (0 external)\n` +
      `  document requests: 1`,
  );
}

await main();
