# NX Downloader

NX Downloader is a modern desktop application built with Electron, designed to search, preview, and extract download links from roms websites. 

The app performs intelligent scraping, displaying game covers, organizing download blocks (Base Game, DLC, Updates) and providing direct download links.

The goal of this project is to provide a fast, safe, and convenient desktop tool for accessing roms content without distractions — ideal for users who want clean access to the download information.

## 🔑 Key Features
- 🔍 Fast game search with cover preview
- 🤔 Provider selector
- 📦 Organized download blocks (Base Game, DLC, Updates, etc.)
- 🔗 Host detection (1Fichier, MegaUp, FreeDL, etc.)
- 📋 Copy link button for quick access
- ⚡ Modern, dark-mode UI inspired by game launchers
- 🚀 Animated splash screen on startup
- 🔄 Independent fork builds (upstream auto-updates disabled)
- 🖥️ Multi-platform builds for Windows (.exe), macOS (.dmg), and Linux (.AppImage / .deb)
- 🚫 No ads, no popups, no redirects — clean extraction of download information

## 🌐 Currently supported websites
| Name | Search | Extract links |
| -------- | ------- | -------- |
| NxBrew | ✅ | ✅ |
| Romslab | ✅ | ✅ |
| NSWPedia | ✅ | ✅ |
| Romsim | ✅ | ✅ |
| Ziperto | ✅ | ✅ |
| SwitchROM | ✅ | ✅ |
| SwitchRoms - cloudfare protected | ❌ | ❌ |
| APKMARA - cloudfare protected | ❌ | ❌ |

You can open an [issue](https://github.com/Just1diaxx/NXdownloader/issues) to suggest websites!

The application provides a significantly smoother experience compared to browsing the websites manually, removing unnecessary ads, clicks, pages, and popup interruptions.

## 🧩 Technologies Used
- Electron (cross-platform desktop framework)
- electron-builder (packaging + installers)
- electron-updater (auto-updates)
- Axios (HTTP requests)
- Cheerio (web scraping)
- Node.js
- HTML / CSS / JavaScript

## 📥 Download

Compiled builds for Windows, MacOS and Linux are available in:

👉 GitHub --> Releases

## ⚙️ How to build
- Download node.js by their official website (https://nodejs.org/en/download)
- Download the project by this page
- Open it with a terminal
- Execute `npm i` (Installs all dependencies from package.json)
- Execute `npm run build` (The installer/executable will appear inside the `/dist` directory.)

## Optional Byparr fallback (Darkaxt fork)

This branch uses Axios first for all provider HTML requests. No browser service
is required for successful direct requests. Open **Byparr settings**, enter your
own HTTP(S) Byparr base URL (e.g. `http://localhost:8191`), save, and test the
connection. An empty URL disables fallback. Settings stay on the desktop;
no service address is embedded in the application or published.

Only positively identified browser interstitial responses are eligible for
fallback. Ordinary authorization errors, missing pages, rate limits and
server errors are returned without submitting browser work. A direct timeout
may be retried once. Blank parser output is not proof of an interstitial.
Each logical GET still starts with direct HTTP, even after a previous fallback.

The client targets [Darkaxt/Byparr's custom-post branch](https://github.com/Darkaxt/Byparr/tree/custom-post):
- Browser-free readiness via `GET /ready`.
- One `POST /v1` carrying a generated request ID, followed by queue-state
  polling on `GET /queue/{requestId}`; failed polls do not replay requests.
- A 60-second browser execution budget, separate from a 15-minute whole
  request ceiling (queue wait + execution + cleanup).
- Cancel or start a new search to abort the outstanding HTTP requests and
  feedback polling. Concurrent identical requests within an operation share
  a single submission.
- Preserve the actual target HTTP status and HTML; never treat solver success
  alone as proof that the target request succeeded.

Network operations and provider parsing run in the main process. The renderer
runs with a sandboxed preload, context isolation, no Node integration and a
restricted IPC interface. The fork uses Electron 44.13.3 (Node.js 24)
instead of the upstream Electron 28, which is incompatible with recent
Cheerio/Undici releases. Parsed detail targets are limited to the configured
provider hostname (including its www alias). Use a trusted Byparr endpoint;
the remote browser is not a network sandbox controlled by this application.

The existing NSWPedia JavaScript-specific Puppeteer workflow is retained,
with cancellation and guaranteed cleanup. POST replay and custom scripts are
not needed by the current GET-based HTML providers and are not enabled.

Upstream auto-updates are disabled on this branch to prevent the original
project's releases overwriting the fork. Build artifacts can be produced using
the existing build workflow; a fork-specific signed release feed is not yet
configured.

### Regression tests

```sh
npm test
```

Tests use simulated Axios and Byparr responses, without contacting any provider
or requiring a live Byparr service. The integration is intended for fetching
content you are authorized to access.
