#!/usr/bin/env bun
// The licensed Replica font stays out of this public repository.
// Set NULLA_FONT_DIR in .env.local so validation rebuilds the subset when its inputs change.
// Only `bun run fonts:publish` sends the compiled subset to Vercel Preview and Production.
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const FONT_ENV = "NULLA_FONT_SANS";
const CHARS_ENV = "NULLA_FONT_CHARS";
const ROOT = resolve(import.meta.dir, "..");
const CACHE = resolve(ROOT, ".fonts", "cache");

function glyphs(text: string) {
  // Decode only character references so punctuation stays literal.
  const decoded = text.replace(/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi, (ref) => Bun.markdown.render(ref, {}));
  // System-font spaces preserve the line breaks. Keep nonbreaking and other visible spaces in Replica.
  const chars = [...new Set(decoded.replace(/[ \t\n\f\r]/g, ""))].sort().join("");
  // Replica uses these five standard ligatures. Keep shorter matches inside longer runs.
  const ligatures = ["ff", "fi", "fl", "ffi", "ffl"].filter((pair) => decoded.includes(pair));
  return { chars, ligatures };
}

export function pageChars(...pages: string[]) {
  // Only text set in Replica needs glyphs. Keep these exclusions in sync with --mono in styles.css.
  let text = "";
  for (const html of pages) {
    let excluded = 0;
    new HTMLRewriter()
      .on("head, title, script, style, .index, .colophon .specs, .colophon nav, .not-found .status", {
        element(el) {
          excluded++;
          el.onEndTag(() => { excluded--; });
        },
      })
      .onDocument({
        text(chunk) {
          if (!excluded) text += chunk.text + (chunk.lastInTextNode ? " " : "");
        },
      })
      .transform(html);
  }
  return glyphs(text);
}

type Usage = ReturnType<typeof pageChars>;

function readSubset(file: string): string | undefined {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return;
  if (!info.isFile()) throw new Error(`Expected a regular font file: ${file}`);
  const bytes = readFileSync(file);
  if (bytes.length < 48 || bytes.toString("ascii", 0, 4) !== "wOF2" || bytes.readUInt32BE(8) !== bytes.length) return;
  return bytes.toString("base64");
}

function subset(sourceDir: string, used: Usage): string {
  mkdirSync(CACHE, { recursive: true });
  const { chars, ligatures } = used;
  const input = resolve(sourceDir, "ReplicaLL-Regular.otf");
  const args = [
    "--from", "fonttools==4.69.1", "--with", "brotli==1.2.1", "pyftsubset",
    `--text=${chars}`, "--no-ignore-missing-unicodes", "--flavor=woff2",
    "--desubroutinize", "--layout-features=kern,liga", "--no-layout-closure",
  ];
  if (ligatures.length) args.push(`--glyphs=${ligatures.map((s) => [...s].join("_")).join(",")}`);
  const id = new Bun.CryptoHasher("sha256").update(readFileSync(input)).update(JSON.stringify(args)).digest("hex");
  const file = resolve(CACHE, `sans-${id}.woff2`);
  const cached = readSubset(file);
  if (cached) return cached;

  console.warn(`Subsetting Replica for ${[...chars].length} characters`);
  const work = mkdtempSync(resolve(CACHE, "subset-"));
  try {
    const temp = resolve(work, "font.woff2");
    const run = Bun.spawnSync(["uvx", ...args, input, `--output-file=${temp}`]);
    if (run.exitCode !== 0) throw new Error(`pyftsubset failed for Replica: ${run.stderr.toString()}`);
    const font = readSubset(temp);
    if (!font) throw new Error("Invalid WOFF2 output for Replica");
    renameSync(temp, file);
    return font;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function manifest(used: Usage, font: string): string {
  const sha256 = new Bun.CryptoHasher("sha256").update(font).digest("hex");
  return JSON.stringify({ ...used, sha256 });
}

function rule(font: string): string {
  return `@font-face{font-family:"Replica";src:url(data:font/woff2;base64,${font}) format("woff2");font-display:swap}`;
}

export function fontFaceCss(used: Usage): string {
  const dir = process.env.NULLA_FONT_DIR;
  if (dir && !process.env.VERCEL) return rule(subset(dir, used));

  const font = process.env[FONT_ENV];
  const covered = process.env[CHARS_ENV];
  if (!process.env.VERCEL && !covered && !font) {
    console.warn("Replica not set; building with system fonts.");
    return "";
  }
  if (!font || covered !== manifest(used, font)) {
    throw new Error("Replica subset does not match the page. Run bun run fonts:publish with NULLA_FONT_DIR set locally.");
  }
  return rule(font);
}

if (import.meta.main) {
  const publish = process.argv[2] === "--publish";
  if (process.argv.length !== 3 || (!publish && process.argv[2].startsWith("-"))) {
    throw new Error("Expected bun site/fonts.ts <font source dir> or bun run fonts:publish");
  }
  const dir = publish ? process.env.NULLA_FONT_DIR : resolve(process.argv[2]);
  if (!dir || process.env.VERCEL) throw new Error("Set NULLA_FONT_DIR locally or run bun site/fonts.ts <font source dir>");

  const check = Bun.spawnSync([process.execPath, "run", "validate"], {
    cwd: ROOT,
    env: { ...process.env, NULLA_FONT_DIR: resolve(dir) },
  });
  if (check.exitCode !== 0) throw new Error(check.stderr.toString());
  const pages = ["index.html", "404.html"].map((file) => readFileSync(resolve(import.meta.dir, "dist", file), "utf8"));
  const used = pageChars(...pages);
  const font = subset(dir, used);
  const css = rule(font);
  if (!pages.every((html) => html.includes(css))) throw new Error("Replica subset changed during validation");
  const values = [
    { name: FONT_ENV, value: font },
    { name: CHARS_ENV, value: manifest(used, font) },
  ];

  if (publish) {
    console.log(check.stdout.toString().trim());
    for (const target of ["preview", "production"]) {
      for (const { name, value } of values) {
        const result = Bun.spawnSync([
          "vercel", "env", "update", name, "--environment", target,
          "--project", "nulla", "--scope", "darkroom-engineering", "--sensitive", "--yes",
        ], { stdin: Buffer.from(value) });
        if (result.exitCode !== 0) {
          throw new Error(`Failed updating ${name} in ${target}. Check Vercel access and rerun fonts:publish before deploying.`);
        }
        console.log(`Updated ${name} in ${target}`);
      }
    }
  } else {
    for (const { name, value } of values) console.log(`${name}=${value}`);
  }
}
