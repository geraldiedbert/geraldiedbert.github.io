# Dependencies

Everything needed to recreate this project from scratch. The exact resolved tree is in `bun.lock`.

## Toolchain

| Tool | Version | Role |
|---|---|---|
| Bun | 1.4.5 | Package manager and script runner |
| Node.js | 24.x | Runtime Astro executes on (the `astro` CLI uses a Node shebang) |
| Git + GitHub | — | Source and hosting (GitHub Pages via Actions) |

## Packages (`package.json`)

| Package | Version | Role | Shipped to browser? |
|---|---|---|---|
| `astro` | ^7.4.14 | Static site generator: pages, Markdown, scoped CSS, view transitions, Vite bundling | Only the small ClientRouter script (~6 KB gzipped) |
| `gsap` | ^3.15.1 | Album animation: tweens + ticker (core only, no plugins) | Yes, album page only (~29 KB gzipped incl. album code) |

There are no dev dependencies. TypeScript checking comes from Astro's built-in preset.

## CI (`.github/workflows/deploy.yml`)

| Action | Version |
|---|---|
| `actions/checkout` | v7 |
| `withastro/action` | v6 (configured with `package-manager: bun@1.4.5`, `node-version: 24`) |
| `actions/deploy-pages` | v5 |

## ChitChat back end (`backend/chitchat.py`, not part of the site build)

| Piece | Role |
|---|---|
| Modal (CLI `pip3 install modal`) | Runs and deploys the back end. Image: Debian + Python 3.11, `ffmpeg`, `chatterbox-tts`, `openai-whisper`, `soundfile`, `fastapi[standard]`, `python-multipart` |
| `.github/workflows/deploy-backend.yml` | `actions/checkout@v7`, `actions/setup-python@v5`, then `modal deploy` |
| Secrets | GitHub: `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `APP_KEY`, optional `HF_TOKEN`. Modal: `chitchat-secrets` (created by the workflow) |

## Recreate from scratch

```sh
# 1. Toolchain
curl -fsSL https://bun.sh/install | bash   # Bun
# install Node 24 (e.g. via nvm, fnm, or nodejs.org)

# 2. Clone and install
git clone https://github.com/geraldiedbert/geraldiedbert.github.io.git
cd geraldiedbert.github.io
bun install                 # installs exactly what bun.lock pins

# 3. Work
bun run dev                 # http://localhost:4321 with hot reload
bun run build               # static site → dist/
bun run preview             # serve dist/ locally
```

Starting a fresh project with the same stack (no clone):

```sh
mkdir site && cd site
bun init -y                 # or write package.json by hand
bun add astro gsap
# then add astro.config.mjs, src/pages/index.astro, etc.
```

## GitHub Pages setup (one-time)

Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
After that, every push to `main` builds and deploys automatically.

## Updating

```sh
bun outdated
bun update                  # within the ^ ranges
bun add astro@latest gsap@latest   # major upgrades: read the changelogs first
```
