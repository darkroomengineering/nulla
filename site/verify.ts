#!/usr/bin/env bun
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = resolve(import.meta.dir, "dist");
const README_PATH = resolve(import.meta.dir, "..", "README.md");
const home = (process.env.NULLA_SITE_ORIGIN || "https://nulla.run").replace(/\/+$/, "") + "/";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function checkCss(file: string, css: string) {
  const message = `${file} must inline CSS resources`;
  assert(!/@import\b|url\((?!\s*["']?data:)/i.test(css), message);

  // image-set() accepts bare strings as URLs. Strings inside type() are MIME types.
  const functions: string[] = [];
  for (const [token] of css.matchAll(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[\w-]*\(|\)/g)) {
    if (token.endsWith("(")) functions.push(token.toLowerCase());
    else if (token === ")") functions.pop();
    else if (/^["']/.test(token) && /^(?:-webkit-)?image-set\($/.test(functions.at(-1) ?? "")) {
      assert(/^["']data:/i.test(token), message);
    }
  }
}

// 1. Both pages are self-contained. Only the homepage runs JavaScript.
function checkPage(file: "index.html" | "404.html") {
  const markup = readFileSync(resolve(DIST, file), "utf8");
  const icons = new Set<string>();
  const counts = new Map<string, number>();
  let canonicals = 0;
  let axioms = 0;
  let items = 0;
  let scripts = 0;
  let inlineJs = "";
  let css = "";
  new HTMLRewriter()
    .on("*", {
      element(el) {
        counts.set(el.tagName, (counts.get(el.tagName) ?? 0) + 1);
        for (const [name] of el.attributes) {
          assert(!/^on[a-z]/i.test(name), `${file} has an inline event handler: ${name}`);
        }
      },
    })
    .on("ol.axioms", { element() { axioms++; } })
    .on("ol.axioms li", { element() { items++; } })
    .on("[src], [srcset], [poster], object[data], image, use", {
      element(el) {
        throw new Error(`${file} must not load resources via <${el.tagName}>`);
      },
    })
    .on("link", {
      element(el) {
        const rel = el.getAttribute("rel")?.toLowerCase();
        const href = el.getAttribute("href") ?? "";
        if (file === "index.html" && rel === "canonical") {
          assert(href === home, `index.html canonical URL must be ${home}`);
          canonicals++;
          return;
        }
        if (file === "index.html" && rel === "alternate") return;
        const icon = /^data:image\/(png;base64|svg\+xml),./i.exec(href);
        assert(rel === "icon" && icon, `${file} has an unexpected or external link: ${rel}`);
        icons.add(icon[1].toLowerCase());
      },
    })
    .on("style", {
      text(chunk) {
        css += chunk.text;
      },
    })
    .on("[style]", {
      element(el) {
        css += ";" + el.getAttribute("style");
      },
    })
    .on('script:not([type="application/ld+json"])', {
      element(el) {
        assert(!el.hasAttribute("type") || el.getAttribute("type") === "module", `${file} has an unexpected script type`);
        scripts++;
      },
      text(chunk) {
        inlineJs += chunk.text;
      },
    })
    .transform(markup);
  checkCss(file, css);
  assert(icons.has("png;base64") && icons.has("svg+xml"), `${file} must inline both PNG and SVG favicons`);
  if (file === "index.html") {
    assert(scripts === 1 && inlineJs.trim(), "index.html must contain exactly one nonempty inline script");
    assert(canonicals === 1, "index.html must contain exactly one canonical URL");
    for (const [tag, expected] of Object.entries({ h1: 1, h2: 2, main: 1, footer: 1 })) {
      const count = counts.get(tag) ?? 0;
      assert(count === expected, `index.html must have exactly ${expected} <${tag}> (found ${count})`);
    }
    assert(axioms === 1, 'index.html must contain exactly one <ol class="axioms">');
    assert(items === 7, `<ol class="axioms"> must contain exactly 7 <li> items (found ${items})`);
  } else {
    assert(!counts.has("script"), "404.html must contain zero script tags (no JS, no JSON-LD)");
  }
  return { markup, inlineJs };
}

const { markup: html, inlineJs } = checkPage("index.html");
const gzipBytes = gzipSync(html).byteLength;
const expectedGzipLabel = `${(gzipBytes / 1000).toFixed(1)} KB`;

const inlineJsBytes = Buffer.byteLength(inlineJs);
assert(inlineJsBytes <= 768, `index.html inline JS (${inlineJsBytes} B) exceeds 768 B budget`);
assert(!html.includes("no frameworks or JavaScript"), "index.html must not claim zero JavaScript when shipping inline JS");
assert(gzipBytes <= 16384, `index.html gzip (${gzipBytes} B) exceeds 16,384 B ceiling`);
assert(
  html.includes('<link rel="alternate" type="text/markdown" href="/index.md">'),
  "index.html missing Markdown alternate link",
);
assert(html.includes('class="skip-link"'), "index.html missing skip-link");

const labelMatch = /One request\.\s+([0-9]+\.[0-9]+ KB)\s+compressed\./.exec(html);
assert(Boolean(labelMatch?.[1]), "index.html missing compressed transfer label");
assert(
  labelMatch?.[1] === expectedGzipLabel,
  `index.html transfer label (${labelMatch?.[1]}) does not match actual gzip size (${expectedGzipLabel})`,
);

const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/i.exec(html);
assert(Boolean(ldMatch?.[1]), "index.html missing JSON-LD");
const ldJson = JSON.parse(ldMatch?.[1] ?? "") as { "@graph"?: { "@type"?: string }[] };
const ldTypes = new Set((ldJson["@graph"] ?? []).map((node) => node["@type"]));
assert(ldTypes.has("Organization") && ldTypes.has("WebSite"), "JSON-LD must include Organization and WebSite");

// 2. Real 404 (noindex, no canonical, no JSON-LD, no social metadata, strict 1 request)
const { markup: notFound } = checkPage("404.html");
assert(notFound.includes('content="noindex, nofollow"'), "404.html missing noindex, nofollow");
assert(!/property="og:|name="twitter:/i.test(notFound), "404.html must omit homepage social metadata");

// 3. Discovery files & icon/OG binary geometry. The list is exact: every output is linked from a
// page or fetched by a client convention (/favicon.ico, /apple-touch-icon.png, the IndexNow key).
const builtFiles = readdirSync(DIST).sort();
const indexNowKeys = builtFiles.filter((file) => /^[0-9a-f]{32}\.txt$/.test(file));
assert(indexNowKeys.length === 1, `dist must hold exactly 1 IndexNow key file (found ${indexNowKeys.length})`);
const indexNowKey = indexNowKeys[0] ?? "";
assert(
  readFileSync(resolve(DIST, indexNowKey), "utf8") === indexNowKey.slice(0, 32),
  "IndexNow key file must contain its own key",
);
const expectedFiles = [
  "404.html",
  "404.md",
  "apple-touch-icon.png",
  "favicon.ico",
  "index.html",
  "index.md",
  "llms-full.txt",
  "llms.txt",
  "og.png",
  "robots.txt",
  "sitemap.xml",
  indexNowKey,
].sort();
assert(
  builtFiles.length === expectedFiles.length && builtFiles.every((file, i) => file === expectedFiles[i]),
  `dist must hold exactly the published files\n  expected: ${expectedFiles.join(", ")}\n  built:    ${builtFiles.join(", ")}`,
);

const readmeMd = readFileSync(README_PATH, "utf8");
for (const file of ["index.md", "llms.txt", "llms-full.txt"]) {
  assert(readFileSync(resolve(DIST, file), "utf8") === readmeMd, `${file} must match README.md verbatim`);
}
const sitemap = readFileSync(resolve(DIST, "sitemap.xml"), "utf8");
const entry = /<urlset\b[^>]*>\s*<url><loc>([^<]+)<\/loc>(?:<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>)?<\/url>\s*<\/urlset>\s*$/.exec(sitemap);
assert(entry?.[1] === home, "sitemap.xml must list the home page with an optional date-only lastmod");

function assertPngDimensions(
  file: string,
  expectedW: number,
  expectedH: number,
  bytes = readFileSync(resolve(DIST, file)),
): void {
  assert(bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a", `${file} has an invalid PNG signature`);
  assert(bytes.length >= 45 && bytes.subarray(-8, -4).toString("ascii") === "IEND", `${file} is truncated`);
  const ihdrType = bytes.subarray(12, 16).toString("ascii");
  assert(ihdrType === "IHDR", `${file} missing IHDR chunk (got ${ihdrType})`);
  const w = bytes.readUInt32BE(16);
  const h = bytes.readUInt32BE(20);
  assert(w === expectedW && h === expectedH, `${file} dimensions must be ${expectedW}x${expectedH} (got ${w}x${h})`);
}

assertPngDimensions("og.png", 1200, 630);
assertPngDimensions("apple-touch-icon.png", 180, 180);

const icoBytes = readFileSync(resolve(DIST, "favicon.ico"));
const directoryEnd = 6 + 2 * 16;
assert(icoBytes.length >= directoryEnd, "favicon.ico is missing frame entries");
assert(
  icoBytes.readUInt16LE(0) === 0 && icoBytes.readUInt16LE(2) === 1 && icoBytes.readUInt16LE(4) === 2,
  "favicon.ico must have a valid 2-frame ICO header",
);
for (const [i, size] of [16, 32].entries()) {
  const dir = 6 + i * 16;
  const length = icoBytes.readUInt32LE(dir + 8);
  const start = icoBytes.readUInt32LE(dir + 12);
  assert(icoBytes[dir] === size && icoBytes[dir + 1] === size, `favicon.ico must list a ${size}px frame`);
  assert(start >= directoryEnd && start + length <= icoBytes.length, `favicon.ico ${size}px frame is out of bounds`);
  assertPngDimensions(`favicon.ico ${size}px frame`, size, size, icoBytes.subarray(start, start + length));
}

// 4. Keep operational details out of every published file.
const forbidden = [
  "profiles/",
  "evidence/",
  "blueprints/",
  "contracts/",
  "nulla-kit",
  "nulla.lock",
  "receipt.json",
  "@nulla-label",
  "bench-raw-",
  "altool",
  "PlistBuddy",
  "occlusionState",
  "feTurbulence",
];
for (const file of builtFiles) {
  const bytes = readFileSync(resolve(DIST, file));
  const leak = forbidden.find((term) => bytes.includes(term));
  assert(!leak, `Operational detail leaked into ${file}: ${leak}`);
}

console.log(
  `PASS site/verify.ts (${inlineJsBytes} B inline JS, ${gzipBytes} B / ${expectedGzipLabel} gzip, ${builtFiles.length} files checked)`,
);
