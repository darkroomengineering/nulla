#!/usr/bin/env bun
// Darkroom's Replica faces are licensed, so the font files never enter this public repository.
// Set NULLA_FONT_DIR in .env.local to rebuild changed faces on validation.
// Only `bun run fonts:publish` sends the compiled subsets to Vercel Preview and Production.
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const FACES = [
  { key: "sans", family: "Replica", env: "NULLA_FONT_SANS", source: "ReplicaLL-Regular.otf" },
  { key: "mono", family: "Replica Mono", env: "NULLA_FONT_MONO", source: "ReplicaMonoLL-Regular.otf" },
] as const;
const CHARS_ENV = "NULLA_FONT_CHARS";
const ROOT = resolve(import.meta.dir, "..");
const CACHE = resolve(ROOT, ".fonts", "cache");

function glyphs(text: string) {
  // Decode only character references so punctuation stays literal.
  const decoded = text.replace(/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi, (ref) => Bun.markdown.render(ref, {}));
  // System-font spaces preserve the line breaks. Keep nonbreaking and other visible spaces in Replica.
  const chars = [...new Set(decoded.replace(/[ \t\n\f\r]/g, ""))].sort().join("");
  // Both Replica faces use these five standard ligatures. Keep shorter matches inside longer runs.
  const ligatures = ["ff", "fi", "fl", "ffi", "ffl"].filter((pair) => decoded.includes(pair));
  return { chars, ligatures };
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
  return { sans: glyphs(text.sans), mono: glyphs(text.mono) };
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

function subsets(sourceDir: string, used: Usage): string[] {
  mkdirSync(CACHE, { recursive: true });
  return FACES.map(({ key, source, family }) => {
    const { chars, ligatures } = used[key];
    const input = resolve(sourceDir, source);
    const args = [
      "--from", "fonttools==4.69.1", "--with", "brotli==1.2.1", "pyftsubset",
      `--text=${chars}`, "--no-ignore-missing-unicodes", "--flavor=woff2",
      "--desubroutinize", "--layout-features=kern,liga", "--no-layout-closure",
    ];
    if (ligatures.length) args.push(`--glyphs=${ligatures.map((s) => [...s].join("_")).join(",")}`);
    const id = new Bun.CryptoHasher("sha256").update(readFileSync(input)).update(JSON.stringify(args)).digest("hex");
    const file = resolve(CACHE, `${key}-${id}.woff2`);
    const cached = readSubset(file);
    if (cached) return cached;

    console.warn(`Subsetting ${family} for ${[...chars].length} characters`);
    const work = mkdtempSync(resolve(CACHE, "subset-"));
    try {
      const temp = resolve(work, "font.woff2");
      const run = Bun.spawnSync(["uvx", ...args, input, `--output-file=${temp}`]);
      if (run.exitCode !== 0) throw new Error(`pyftsubset failed for ${source}: ${run.stderr.toString()}`);
      const font = readSubset(temp);
      if (!font) throw new Error(`Invalid WOFF2 output for ${source}`);
      renameSync(temp, file);
      return font;
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
}

// Bind the character sets to the two exact files so a partial publish fails closed.
function manifest(used: Usage, fonts: string[]): string {
  return JSON.stringify({
    sans: used.sans.chars,
    mono: used.mono.chars,
    ligatures: [used.sans.ligatures, used.mono.ligatures],
    sha256: new Bun.CryptoHasher("sha256").update(fonts.join(".")).digest("hex"),
  });
}

function rules(fonts: string[]): string {
  return FACES.map(
    (face, i) =>
      `@font-face{font-family:"${face.family}";src:url(data:font/woff2;base64,${fonts[i]}) format("woff2");font-display:swap}`,
  ).join("");
}

export function fontFaceCss(used: Usage): string {
  const dir = process.env.NULLA_FONT_DIR;
  if (dir && !process.env.VERCEL) return rules(subsets(dir, used));

  const fonts = FACES.map((face) => process.env[face.env] ?? "");
  const covered = process.env[CHARS_ENV];
  if (!process.env.VERCEL && !covered && fonts.every((font) => !font)) {
    console.warn("Replica fonts not set; building with system fonts.");
    return "";
  }
  if (fonts.some((font) => !font) || covered !== manifest(used, fonts)) {
    throw new Error("Replica subsets do not match the page. Run bun run fonts:publish with NULLA_FONT_DIR set locally.");
  }
  return rules(fonts);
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
  const fonts = subsets(dir, used);
  const css = rules(fonts);
  if (!pages.every((html) => html.includes(css))) throw new Error("Replica subsets changed during validation");
  const values = [
    ...FACES.map(({ env }, i) => ({ name: env, value: fonts[i] })),
    { name: CHARS_ENV, value: manifest(used, fonts) },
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
