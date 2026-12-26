#!/usr/bin/env bun
// Darkroom's Replica faces are licensed, so the font files never enter this public repository.
// `bun site/fonts.ts <dir with ReplicaLL-Regular.otf and ReplicaMonoLL-Regular.otf>` subsets both
// to the characters the built pages use and prints the three values to store as build secrets.
// The build inlines them from env; without them it ships the system fallback fonts.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const FACES = [
  { family: "Replica", env: "NULLA_FONT_SANS", source: "ReplicaLL-Regular.otf" },
  { family: "Replica Mono", env: "NULLA_FONT_MONO", source: "ReplicaMonoLL-Regular.otf" },
] as const;
const CHARS_ENV = "NULLA_FONT_CHARS";
// The transfer label's digits change with every edit, so every digit is always covered.
const ALWAYS = "0123456789.";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** The characters a page renders: its text nodes, outside scripts and styles. */
export function pageChars(html: string): Set<string> {
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (_, ref: string) => {
      if (ref[0] !== "#") return ENTITIES[ref.toLowerCase()] ?? "";
      return String.fromCodePoint(ref[1] === "x" || ref[1] === "X" ? Number.parseInt(ref.slice(2), 16) : Number(ref.slice(1)));
    });
  return new Set([...text.replace(/\s/g, ""), ...ALWAYS]);
}

/**
 * @font-face rules for the inlined Replica faces, or "" when the secrets are absent.
 * Throws when a page uses a character the subset lacks, so a text edit cannot silently
 * fall back mid-word, and on Vercel, where shipping without the fonts would be a mistake.
 */
export function fontFaceCss(used: Set<string>): string {
  const fonts = FACES.map((face) => process.env[face.env]);
  const covered = process.env[CHARS_ENV];
  if (fonts.some((font) => !font) || !covered) {
    if (process.env.VERCEL) throw new Error(`Set ${FACES.map((f) => f.env).join(", ")} and ${CHARS_ENV}; run bun site/fonts.ts`);
    console.warn("Replica fonts not set; building with system fonts.");
    return "";
  }
  const missing = [...used].filter((char) => !covered.includes(char));
  if (missing.length > 0) {
    throw new Error(`The fonts do not cover ${JSON.stringify(missing.join(""))}; rerun bun site/fonts.ts and update the secrets.`);
  }
  return FACES.map(
    (face, i) =>
      `@font-face{font-family:"${face.family}";src:url(data:font/woff2;base64,${fonts[i]}) format("woff2");font-display:swap}`,
  ).join("");
}

if (import.meta.main) {
  const sourceDir = process.argv[2];
  if (!sourceDir) throw new Error("usage: bun site/fonts.ts <font source dir>");
  const dist = resolve(import.meta.dir, "dist");
  const used = new Set([
    ...pageChars(readFileSync(resolve(dist, "index.html"), "utf8")),
    ...pageChars(readFileSync(resolve(dist, "404.html"), "utf8")),
  ]);
  const chars = [...used].sort().join("");
  for (const face of FACES) {
    const out = resolve(import.meta.dir, "..", ".fonts", `${face.env}.woff2`);
    mkdirSync(dirname(out), { recursive: true });
    // fonttools pinned to the version Darkroom's site build uses.
    const run = Bun.spawnSync([
      "uvx", "--from", "fonttools==4.69.1", "--with", "brotli", "pyftsubset", resolve(sourceDir, face.source),
      `--text=${chars}`, "--flavor=woff2", "--layout-features=kern,liga", `--output-file=${out}`,
    ]);
    if (run.exitCode !== 0) throw new Error(`pyftsubset failed for ${face.source}: ${run.stderr.toString()}`);
    console.log(`${face.env}=${readFileSync(out).toString("base64")}`);
  }
  console.log(`${CHARS_ENV}=${chars}`);
}
