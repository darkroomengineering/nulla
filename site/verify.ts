#!/usr/bin/env bun
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = resolve(import.meta.dir, "dist");
const README_PATH = resolve(import.meta.dir, "..", "README.md");

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function countTag(markup: string, tag: string): number {
  return (markup.match(new RegExp(`<${tag}\\b`, "gi")) ?? []).length;
}

const html = readFileSync(resolve(DIST, "index.html"), "utf8");
const gzipBytes = gzipSync(html).byteLength;
const expectedGzipLabel = `${(gzipBytes / 1000).toFixed(1)} KB`;

// 1. Micro inline JS only (zero external scripts), strict single request, ultra-lean total document
assert(!/<script\b[^>]*\bsrc=/i.test(html), "index.html must not load external scripts");
const execScripts = [...html.matchAll(/<script\b(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/gi)];
assert(execScripts.length <= 1, `index.html may contain at most 1 inline script (found ${execScripts.length})`);
const inlineJsBytes = execScripts.reduce((acc, m) => acc + Buffer.byteLength(m[1] ?? ""), 0);
assert(inlineJsBytes <= 768, `index.html inline JS (${inlineJsBytes} B) exceeds 768 B budget`);
assert(!html.includes("no frameworks or JavaScript"), "index.html must not claim zero JavaScript when shipping inline JS");
assert(!/<link\b[^>]*rel="stylesheet"/i.test(html), "index.html should stay a single-request self-contained document");
assert(!/<link\b[^>]*rel="manifest"/i.test(html), "index.html must omit external manifest link to remain 1 request");
assert(
  !/<link\b[^>]*rel="(?:preload|prefetch|preconnect)"/i.test(html),
  "index.html must not preload, prefetch, or preconnect external resources",
);
assert(
  /<link\b[^>]*rel="icon"[^>]*href="data:image\/png;base64,/i.test(html),
  "index.html PNG favicon fallback must be an inline data:image/png;base64 URI",
);
assert(
  /<link\b[^>]*rel="icon"[^>]*href="data:image\/svg\+xml,/i.test(html),
  "index.html SVG favicon must be an inline data:image/svg+xml URI",
);
assert(gzipBytes <= 16384, `index.html gzip (${gzipBytes} B) exceeds 16,384 B ceiling`);
assert(html.includes('rel="canonical"'), "index.html missing canonical URL");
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

// 2. Semantic document structure
assert(countTag(html, "h1") === 1, `index.html must have exactly 1 <h1> (found ${countTag(html, "h1")})`);
assert(countTag(html, "h2") === 2, `index.html must have exactly 2 <h2> (found ${countTag(html, "h2")})`);
assert(countTag(html, "main") === 1, `index.html must have exactly 1 <main> (found ${countTag(html, "main")})`);
assert(countTag(html, "footer") === 1, `index.html must have exactly 1 <footer> (found ${countTag(html, "footer")})`);
const axiomsMatch = /<ol\b[^>]*class="axioms"[^>]*>([\s\S]*?)<\/ol>/i.exec(html);
assert(Boolean(axiomsMatch?.[1]), 'index.html missing <ol class="axioms">');
const axiomCount = countTag(axiomsMatch?.[1] ?? "", "li");
assert(axiomCount === 7, `<ol class="axioms"> must contain exactly 7 <li> items (found ${axiomCount})`);

// 3. Real 404 (noindex, no canonical, no JSON-LD, no social metadata, strict 1 request)
const notFound = readFileSync(resolve(DIST, "404.html"), "utf8");
assert(!/<script\b/i.test(notFound), "404.html must contain zero script tags (no JS, no JSON-LD)");
assert(!/<link\b[^>]*rel="stylesheet"/i.test(notFound), "404.html must not link an external stylesheet");
assert(!/<link\b[^>]*rel="manifest"/i.test(notFound), "404.html must omit external manifest link");
assert(
  !/<link\b[^>]*rel="(?:preload|prefetch|preconnect)"/i.test(notFound),
  "404.html must not preload, prefetch, or preconnect external resources",
);
assert(
  /<link\b[^>]*rel="icon"[^>]*href="data:image\/png;base64,/i.test(notFound),
  "404.html PNG favicon fallback must be an inline data:image/png;base64 URI",
);
assert(
  /<link\b[^>]*rel="icon"[^>]*href="data:image\/svg\+xml,/i.test(notFound),
  "404.html SVG favicon must be an inline data:image/svg+xml URI",
);
assert(notFound.includes('content="noindex, nofollow"'), "404.html missing noindex, nofollow");
assert(!notFound.includes('rel="canonical"'), "404.html must not declare a canonical URL");
assert(!/property="og:|name="twitter:/i.test(notFound), "404.html must omit homepage social metadata");

// 4. Discovery files & icon/OG binary geometry. The list is exact: every output is linked from a
// page or fetched by a client convention (/favicon.ico, /apple-touch-icon.png, the IndexNow key).
const indexNowKeys = readdirSync(DIST).filter((file) => /^[0-9a-f]{32}\.txt$/.test(file));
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
const builtFiles = readdirSync(DIST).sort();
assert(
  builtFiles.join() === expectedFiles.join(),
  `dist must hold exactly the published files\n  expected: ${expectedFiles.join(", ")}\n  built:    ${builtFiles.join(", ")}`,
);

const readmeMd = readFileSync(README_PATH, "utf8");
for (const file of ["index.md", "llms.txt", "llms-full.txt"]) {
  assert(readFileSync(resolve(DIST, file), "utf8") === readmeMd, `${file} must match README.md verbatim`);
}
assert(
  /^\s*<url><loc>[^<]+<\/loc>(<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>)?<\/url>$/m.test(
    readFileSync(resolve(DIST, "sitemap.xml"), "utf8"),
  ),
  "sitemap.xml must list the home page with an optional date-only lastmod",
);

function assertPngDimensions(file: string, expectedW: number, expectedH: number): void {
  const bytes = readFileSync(resolve(DIST, file));
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  assert(bytes.byteLength >= 24, `${file} is truncated`);
  for (let i = 0; i < pngSig.length; i++) {
    assert(bytes[i] === pngSig[i], `${file} does not start with a valid PNG signature`);
  }
  const ihdrType = bytes.subarray(12, 16).toString("ascii");
  assert(ihdrType === "IHDR", `${file} missing IHDR chunk (got ${ihdrType})`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = view.getUint32(16, false);
  const h = view.getUint32(20, false);
  assert(w === expectedW && h === expectedH, `${file} dimensions must be ${expectedW}x${expectedH} (got ${w}x${h})`);
}

assertPngDimensions("og.png", 1200, 630);
assertPngDimensions("apple-touch-icon.png", 180, 180);

const icoBytes = readFileSync(resolve(DIST, "favicon.ico"));
assert(icoBytes.byteLength >= 22, "favicon.ico is truncated");
const icoView = new DataView(icoBytes.buffer, icoBytes.byteOffset, icoBytes.byteLength);
assert(
  icoView.getUint16(0, true) === 0 && icoView.getUint16(2, true) === 1 && icoView.getUint16(4, true) === 2,
  "favicon.ico must have a valid 2-frame ICO header",
);

// 5. Trim-A boundary guard: zero operational playbook leakage
const combined = html + notFound + readFileSync(resolve(DIST, "index.md"), "utf8");
for (const forbidden of [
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
]) {
  assert(!combined.includes(forbidden), `Operational detail leaked into public build: ${forbidden}`);
}

console.log(
  `PASS site/verify.ts (${inlineJsBytes} B inline JS, 1 request, ${gzipBytes} B / ${expectedGzipLabel} gzip, Trim A verified)`,
);
