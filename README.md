# Web Capture

Minimal Chrome and Brave extension to capture a whole web page, top to bottom, and download it as PDF, PNG, JPG or WebP. At least 2x resolution, lossless whenever that is also the lightest option.

- **Manifest V3** — a single popup. Nothing leaves the browser.
- **Chrome DevTools Protocol** — native screenshots through `chrome.debugger`.
- **Vite** + **TypeScript** — build, no framework and no runtime dependencies.
- **Tailwind CSS 4** — design tokens, light/dark mode following the system.
- **Fontsource** — self-hosted fonts.
- **Vitest** — unit tests; **Oxlint** + **Prettier** — linting and formatting.
- **pnpm** — package manager.

![cover](./public/cover.webp)

## Usage

1. Open the page, click the extension and choose a format. The last one is remembered.
2. Click **Capturar página** and keep the popup open: closing it cancels the capture and restores the page.
3. The file is saved on its own, named after the page, and the popup confirms it. PDFs also open in a new tab.

| Format | Compression                                            | Very long pages                     |
| :----- | :----------------------------------------------------- | :---------------------------------- |
| PDF    | Lossless, or JPEG for the screens where it weighs less | One continuous page, no page breaks |
| PNG    | Lossless                                               | One file                            |
| JPG    | Quality 85                                             | Numbered files, from 65,535 px tall |
| WebP   | Lossless or quality 85, whichever weighs less          | Numbered files, from 16,383 px tall |

- Lazy images and content that appears on scroll are loaded first.
- Fixed headers show once at the top; bars and buttons fixed to the bottom, once at the end.
- Text in the PDF is an image, so it cannot be selected.
- Browser pages (`chrome://`) and the Chrome Web Store cannot be captured. Scrolling panels inside a page are captured as they are shown.

### Permissions

- `debugger` — takes the screenshots. Chrome describes it as access to all your data on all websites. It is used on the active tab, only while a capture is running; Chrome shows a debugging bar meanwhile.
- `downloads` — saves the file and checks that it reached the disk before saying so.

### Performance

Measured on Windows 11 with Chromium 159 at 1384 px wide and 2x. Times go from the click to the download.

| Page                      | Screens | PDF            | PNG             | JPG            | WebP           |
| :------------------------ | ------: | :------------- | :-------------- | :------------- | :------------- |
| Portfolio                 |       4 | 1.0 s · 0.7 MB | 0.9 s · 0.5 MB  | 0.9 s · 0.7 MB | 1.3 s · 0.4 MB |
| Unsplash, photos          |       7 | 3.2 s · 2.9 MB | 3.9 s · 18.8 MB | 1.7 s · 2.8 MB | 3.5 s · 1.9 MB |
| Wikipedia, 59,600 px tall |      79 | 12.8 s · 33 MB | 14.6 s · 46 MB  | 12.7 s · 37 MB | 14.3 s · 25 MB |

## Installation

1. Download `web-capture-vX.Y.Z.zip` from the [latest release](https://github.com/hectorolisan/web-capture/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `brave://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

## Project Structure

```
/
├── .github/workflows/
│   ├── ci.yml              # Lint, format, test and build
│   └── release.yml         # Zip + GitHub release on v* tags
├── public/
│   ├── cover.webp
│   ├── icons/              # Extension icons (PNG only)
│   └── manifest.json       # Extension manifest, holds the version
├── src/                    # Tests sit next to each file
│   ├── background.ts       # Restores the tab if the popup closes
│   ├── canvas.ts           # JPG and WebP
│   ├── capture.ts          # DevTools commands, screen by screen
│   ├── client.ts           # Popup side of the worker
│   ├── encoder.ts          # Worker: encodes one large image
│   ├── export.ts           # Formats, shared types and file names
│   ├── main.ts             # Entry: fonts, styles and popup
│   ├── page.ts             # Runs inside the page: load, freeze, scroll, restore
│   ├── pdf.ts
│   ├── png.ts
│   ├── popup.ts
│   ├── rows.ts             # Lossless pixel rows for PNG and PDF
│   ├── style.css           # Tailwind + design tokens
│   └── worker.ts           # Worker: builds the file during the capture
├── index.html              # Popup markup and credits
├── AGENTS.md
├── LICENSE
├── package.json
└── vite.config.ts
```

## Available Scripts

| Command             | Action                                                    |
| :------------------ | :-------------------------------------------------------- |
| `pnpm install`      | Install all dependencies                                  |
| `pnpm dev`          | Serve the popup as a page at `localhost:5173`             |
| `pnpm build`        | Type-check and build the unpacked extension into `./dist` |
| `pnpm lint`         | Run Oxlint                                                |
| `pnpm format`       | Format with Prettier                                      |
| `pnpm format:check` | Check formatting                                          |
| `pnpm test`         | Run Vitest                                                |

> You can also use `npm` or `bun` if you prefer.

## Releasing

Bump `version` in `public/manifest.json`, commit, then push the matching tag (`v1.2.3`). The release workflow fails if they differ.

---

Developed by Héctor Olivares Sánchez.
Inspired by [GoFullPage](https://chromewebstore.google.com/detail/gofullpage-full-page-scre/fdpohaocaechififmbbbbbknoalclacl).
