#!/usr/bin/env bun
// Darkroom's Replica faces are licensed, so the font files never enter this public repository.
// `bun site/fonts.ts <dir with ReplicaLL-Regular.otf and ReplicaMonoLL-Regular.otf>` subsets both
// to the characters the built pages use and prints the three values to store as build secrets.
// The build inlines them from env; without them it ships the system fallback fonts.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const FACES = [
  { key: "sans", family: "Replica", env: "NULLA_FONT_SANS", source: "ReplicaLL-Regular.otf" },
  { key: "mono", family: "Replica Mono", env: "NULLA_FONT_MONO", source: "ReplicaMonoLL-Regular.otf" },
] as const;
const CHARS_ENV = "NULLA_FONT_CHARS";

function characters(text: string): string {
  // Decode only character references so punctuation stays literal.
  const decoded = text.replace(/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi, (ref) => Bun.markdown.render(ref, {}));
  // System-font spaces preserve the line breaks. Keep nonbreaking and other visible spaces in Replica.
  return [...new Set(decoded.replace(/[ \t\n\f\r]/g, ""))].sort().join("");
}

export function pageChars(...pages: string[]) {
  // The transfer label can use any digit. Match the --mono selectors in styles.css.
  const text = { sans: "", mono: "0123456789." };
  for (const html of pages) {
    let face: keyof typeof text | undefined = "sans";
    const reader = new HTMLRewriter().onDocument({
      text(chunk) {
        if (face) text[face] += chunk.text + (chunk.lastInTextNode ? " " : "");
      },
    });
    for (const [selector, key] of [
      ["head, title, script, style", undefined],
      [".index, .colophon .specs, .colophon nav, .not-found .status", "mono"],
    ] as const) {
      reader.on(selector, {
        element(el) {
          const parent = face;
          face = key;
          el.onEndTag(() => { face = parent; });
        },
      });
    }
    reader.transform(html);
  }
  return { sans: characters(text.sans), mono: characters(text.mono) };
}

/**
 * @font-face rules for the inlined Replica faces, or "" when the secrets are absent.
 * Throws when a page uses a character the subset lacks, so a text edit cannot silently
 * fall back mid-word, and on Vercel, where shipping without the fonts would be a mistake.
 */
export function fontFaceCss(used: ReturnType<typeof pageChars>): string {
  const fonts = FACES.map((face) => process.env[face.env]);
  const covered = process.env[CHARS_ENV];
  if (fonts.some((font) => !font) || !covered) {
    if (process.env.VERCEL) throw new Error(`Set ${FACES.map((f) => f.env).join(", ")} and ${CHARS_ENV}; run bun site/fonts.ts`);
    console.warn("Replica fonts not set; building with system fonts.");
    return "";
  }
  const coverage: unknown = JSON.parse(covered);
  if (!coverage || typeof coverage !== "object" || !("sans" in coverage) || !("mono" in coverage)) {
    throw new Error(`Invalid ${CHARS_ENV}; rerun bun site/fonts.ts`);
  }
  for (const { key, family } of FACES) {
    const glyphs = coverage[key];
    if (typeof glyphs !== "string") throw new Error(`Missing ${family} coverage in ${CHARS_ENV}`);
    const missing = [...used[key]].filter((char) => !glyphs.includes(char));
    if (missing.length > 0) {
      throw new Error(`${family} does not cover ${JSON.stringify(missing.join(""))}; rerun bun site/fonts.ts and update the secrets.`);
    }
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
  const chars = pageChars(
    readFileSync(resolve(dist, "index.html"), "utf8"),
    readFileSync(resolve(dist, "404.html"), "utf8"),
  );
  for (const face of FACES) {
    const out = resolve(import.meta.dir, "..", ".fonts", `${face.env}.woff2`);
    mkdirSync(dirname(out), { recursive: true });
    // fonttools pinned to the version Darkroom's site build uses.
    const run = Bun.spawnSync([
      "uvx", "--from", "fonttools==4.69.1", "--with", "brotli", "pyftsubset", resolve(sourceDir, face.source),
      `--text=${chars[face.key]}`, "--no-ignore-missing-unicodes", "--flavor=woff2",
      "--desubroutinize", "--layout-features=kern,liga", `--output-file=${out}`,
    ]);
    if (run.exitCode !== 0) throw new Error(`pyftsubset failed for ${face.source}: ${run.stderr.toString()}`);
    console.log(`${face.env}=${readFileSync(out).toString("base64")}`);
  }
  console.log(`${CHARS_ENV}=${JSON.stringify(chars)}`);
}
