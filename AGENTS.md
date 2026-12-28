# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Project

**Web Capture** is a Manifest V3 extension for Chrome and Brave: it captures the whole page of the active tab and
downloads it as PDF, PNG, JPG or WebP. Vite + TypeScript + Tailwind CSS 4, no framework, no runtime dependencies. All
visible content is in Spanish.

## Commands

pnpm is the package manager (`pnpm-lock.yaml` is committed; npm/bun also work).

- `pnpm dev` — serves the popup as a normal page at localhost:5173 (layout only, there is no `chrome` API there)
- `pnpm build` — type-check + unpacked extension in `./dist` (load it from `chrome://extensions`)
- `pnpm lint` — Oxlint
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm test` — Vitest, node environment by default; DOM tests opt into jsdom with `// @vitest-environment jsdom`.
  Needs Node 25+ for `Uint8Array.fromBase64` (CI uses 26)

CI: `.github/workflows/ci.yml` runs lint, format check, tests and build on PRs and `main`. Actions are pinned to a SHA.
No Dependabot: dependencies are updated by hand. `pnpm-workspace.yaml` sets `minimumReleaseAge: 1440` (no package
published less than a day ago).

Release: bump `version` in `public/manifest.json` (its only home, `package.json` has none), then push the tag
`v<version>`. `.github/workflows/release.yml` checks that both match and publishes the zip.

## Architecture

`popup.ts` runs the capture: `capture.ts` drives the tab through `chrome.debugger`, `page.ts` runs inside the page, and
`client.ts` sends each screen to `worker.ts`, which builds the file while the next screen is being captured.

- **Never use `captureBeyondViewport`**: it needs fewer calls, but it hangs the tab for good on long complex pages (the
  Spanish Wikipedia article on the Canary Islands, for one) and repeats the page past 16384 px. Making the viewport
  taller is not an option either: it changes every layout that uses `vh`.
- **`page.ts` functions are turned into text** and evaluated in an isolated world: they cannot use imports or anything
  outside their own body. State between calls lives in `globalThis.webCapture`.
- **Restoring the page**: `release()` runs when the capture ends, from `background.ts` when the popup closes, and
  `page.ts` restores itself after 10 s without news (the user cancelled from the debugging bar). Any new change to the
  page has to be undone in `restore()`.
- **Fixed and sticky elements**: fixed ones show only on the first or the last screen, sticky ones go back to their
  place in the flow. Screens overlap, and the later one always wins.
- **Sizes**: `top` is always in image pixels. The scale is `max(2, monitor)`, without the browser zoom.
- **Lightest file**: flat content weighs less lossless and photos less lossy. PDF decides per screen, WebP per file;
  `rows.ts` picks the PNG filter per screen. WebP quality 1 is lossless in Chrome.
- **Adding a format**: an `Exporter` in `EXPORTERS` (`export.ts`) and an option in `index.html`.
- **Encoding blocks its thread**, so each large JPG or WebP gets its own `encoder.ts` worker.
- **Tests** mock `chrome`, canvas and workers. Check changes to the capture by hand in a real browser: a long page, one
  with fixed bars, one with photos, and with the browser zoom changed.
- **Permissions**: only `debugger` and `downloads`; `src/manifest.test.ts` enforces it.
- **Saving**: `save()` in `popup.ts` waits for `chrome.downloads` to report the file as complete, so the message is never
  a guess. The PDF tab opens a `blob:` URL (opening the file itself needs access to file URLs) and closes the popup, so
  it goes last. The PDF carries the page title because the tab shows it.
- **CSP**: `public/manifest.json` only allows the extension's own files. No inline scripts or styles, no `data:` URLs
  (hence `assetsInlineLimit: 0` and `Uint8Array.fromBase64`) and no network.
- **Page data is untrusted**: the title goes through `fileName()`, and stored values are validated on read.
- **Body font**: Chrome injects its own unlayered `body` font on extension pages, so ours is set outside `@layer`.
- **Icons**: PNG only, black rounded square like the other extensions. Chrome does not accept SVG or WebP.
- **Design tokens**: same system as `color-picker`, in `src/style.css`. Light/dark follows `prefers-color-scheme`. Use
  the tokens, not hardcoded colors.

## Conventions

- Conventional Commits, in English, lowercase, no body.
- Features go in a `feat/<slug>` branch with a pull request; everything else goes straight to `main`.
- Code, comments and docs in English.
