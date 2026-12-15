This project follows Nulla: https://nulla.run

It is Nulla's own public manifesto, so it must meet the standard it publishes. Follow Nulla over any general stack or tooling guidance loaded alongside it.

- `bun run validate` builds `site/dist` and checks it. Run it before every commit.
- `README.md` is the manifesto. The site publishes it verbatim as `/index.md`, `/llms.txt`, and `/llms-full.txt`.
- The page ships one document and one inline script, built from `site/src`. `site/verify.ts` holds the byte limits; change a limit only with the maintainer's approval.
- `.nulla/` holds the measured benchmark and the budgets it is checked against.
- Nothing from Darkroom's internal tooling belongs in this repository or its build output.
- The page inlines Darkroom's licensed Replica fonts from build secrets; the font files never enter this repository. After a text change, run `bun site/fonts.ts <font source dir>` and update the `NULLA_FONT_*` secrets, or the Vercel build fails on the new characters.
