#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = resolve(import.meta.dir, "dist");

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const html = readFileSync(resolve(DIST, "index.html"), "utf8");
const gzipBytes = gzipSync(html).byteLength;

// 1. Zero JS, single request, ultra-lean total document
assert(!/<script\b(?![^>]*type="application\/ld\+json")/i.test(html), "index.html must ship 0 bytes of executable JS");
assert(!/<link\b[^>]*rel="stylesheet"/i.test(html), "index.html should stay a single-request self-contained document");
assert(gzipBytes <= 8192, `index.html gzip (${gzipBytes} B) exceeds 8 KB ceiling`);
assert(html.includes('rel="canonical"'), "index.html missing canonical URL");
assert(html.includes('class="skip-link"'), "index.html missing skip-link");

const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/i.exec(html);
assert(Boolean(ldMatch?.[1]), "index.html missing JSON-LD");
JSON.parse(ldMatch?.[1] ?? "");

// 2. Real 404 (noindex, no canonical)
const notFound = readFileSync(resolve(DIST, "404.html"), "utf8");
assert(notFound.includes('content="noindex, nofollow"'), "404.html missing noindex, nofollow");
assert(!notFound.includes('rel="canonical"'), "404.html must not declare a canonical URL");

// 3. Discovery files
for (const file of ["index.md", "llms.txt", "404.md", "robots.txt", "sitemap.xml", "favicon.svg", "og.png", "manifest.webmanifest"]) {
  assert(existsSync(resolve(DIST, file)), `Missing ${file}`);
}

// 4. Trim-A boundary guard: zero operational playbook leakage
const combined = html + readFileSync(resolve(DIST, "index.md"), "utf8");
for (const forbidden of ["profiles/", "evidence/", "blueprints/", "contracts/", "altool", "PlistBuddy", "occlusionState", "feTurbulence"]) {
  assert(!combined.includes(forbidden), `Operational detail leaked into public build: ${forbidden}`);
}

console.log(`PASS site/verify.ts (0 B JS, 1 request, ${(gzipBytes / 1024).toFixed(2)} KB gzip, Trim A verified)`);
