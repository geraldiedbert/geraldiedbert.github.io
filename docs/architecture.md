# Architecture

**Stack:** Bun (package manager) → Astro (static site generator) → plain CSS + GSAP → GitHub Actions → GitHub Pages.

Runtime dependencies: `astro`, `gsap`. Nothing else.

```
Bun ──installs / runs──▶ Astro (Vite under the hood)
                          ├─ .astro components  → static HTML   (build time)
                          ├─ Markdown posts      → /posts/<slug>/ (build time)
                          ├─ scoped CSS + global tokens
                          └─ <script> → bundled GSAP            (browser)
push to main ─▶ GitHub Actions (withastro/action) ─▶ dist/ ─▶ GitHub Pages
```

## Decisions

### Astro, not plain HTML, React, or bare Vite

| Option | Why not |
|---|---|
| Plain HTML + CDN scripts (the old site) | Every post is a hand-written HTML file. No Markdown, no shared layout, no routing. |
| React / Next.js | Ships a UI runtime that adds nothing for a GSAP-driven page. GSAP mutates the real DOM, which fights a virtual DOM. |
| Bare Vite | Equally light, but Markdown, routing and layouts would have to be wired up by hand. |
| **Astro** ✅ | Builds plain HTML and ships no JS by default. Markdown content collections, file-based routing, built-in view transitions, and an official GitHub Pages action. |

**How Astro works (for a React developer):**

- A `.astro` file looks like JSX, but its frontmatter (between the `---` lines) runs **once at build time** in Node. It never runs in the browser. Think "templating language with components", not "UI runtime".
- `<script>` tags are the only code that runs in the browser. Vite bundles them, so `import { gsap } from 'gsap'` works with tree-shaking.
- `<style>` tags are scoped to the component automatically.
- No React is installed. Framework "islands" could be added later per component if ever needed.

### Bun, not npm

Bun is already installed locally, installs much faster, and replaces npm with one tool (`bun install`, `bun run dev`). Bun is used **only as the package manager and script runner**. Astro itself still runs on Node (via the `astro` binary's shebang), which is Astro's officially supported runtime. CI pins the same Bun version (see `.github/workflows/deploy.yml`). Switching to pnpm later just means deleting `bun.lock` and running `pnpm install`.

### Plain CSS, not Tailwind / Sass / CSS-in-JS

- The design is minimal and custom. About 10 tokens (`src/styles/global.css` `:root`) cover the palette, type and spacing.
- Component `<style>` blocks are scoped by Astro, which gives CSS Modules behaviour with no config.
- Modern CSS has nesting, `clamp()`, `color-mix()` and container queries natively, so Sass isn't needed.
- Fonts are the **system stack** (`system-ui`, `ui-monospace`): no web font downloads. They're close to the reference's look on macOS/iOS.

### GSAP (core only) for the album

- One number, `state.pos` (wheel position in card units), is the single source of truth. It is never wrapped or reset; each card's angle is computed with a modular "shortest distance" from it, so the wheel loops infinitely in both directions without any jump. Every input (wheel, right-drag, touch, keys, focus, click) just tweens `state.pos` with `gsap.to`.
- One `gsap.ticker` callback renders every card from `state.pos`:
  `transform: rotate(angle) translateY(-radius) scale(s)`. Each card's untransformed centre sits at the circle's centre (below the viewport), so rotating then pushing out along the radius places it on the arc, already tilted to follow the curve.
- The record animation is a GSAP timeline over per-card effect values (`fx.angle`, `fx.opacity`, `fx.scale`) layered on top of the wheel position.
- Plugins (Observer, Flip, ScrollTrigger) were considered and turned out to be unnecessary. Custom pointer handling was needed anyway for "right button only" dragging, and the record animation is simple enough without Flip. Only GSAP core is bundled (~27 KB gzipped).

### View Transitions (Astro `<ClientRouter />`) for album → post

- Each post is a real page (`/posts/<slug>/`): linkable, indexable, and Back/Forward work.
- `<ClientRouter />` turns navigation into a same-document View Transition. The chosen card gets `view-transition-name: cover-<slug>` just before navigating, and the post header's small cover has the same name, so the browser morphs one into the other (the "album moves to the top-middle" effect). The article has a custom `rise-in` animation.
- Coming back, the album reads the last slug from `sessionStorage`, starts on that card, and gives it the same transition name so the cover morphs back into the wheel.
- Browsers without View Transitions get Astro's animated fallback. `prefers-reduced-motion` collapses all motion.

**Lifecycle rule:** pages swap without a full reload, so `album.ts` mounts on `astro:after-swap` (before the new snapshot is taken, so cards are already positioned) and on `astro:page-load`, and tears down on `astro:before-swap`. Any future page script that keeps state or listeners must follow the same pattern.

### Content as Markdown collections

`src/content.config.ts` defines a `posts` collection (glob loader + zod schema). Adding a file to `src/content/posts/` adds a card and a page. The schema validates frontmatter at build time, so a typo fails the build instead of shipping a broken card.

### Hosting: GitHub Actions → GitHub Pages

The old site was served by Pages' "legacy" branch mode (raw files from `main`). Astro needs a build step, so `.github/workflows/deploy.yml` builds with `withastro/action` and deploys with `actions/deploy-pages`. **Repo Settings → Pages → Source must be "GitHub Actions".**

## Input handling details

| Input | Behaviour |
|---|---|
| Wheel / trackpad | The dominant axis drives the wheel: trackpad sideways swipe (`deltaX`) or mouse wheel (`deltaY`). All wheel events are `preventDefault`ed (the page never scrolls; also stops swipe-to-go-back). 140 ms after the last event it snaps, leaning in the direction of travel so one mouse-wheel notch always moves exactly one card. |
| Right mouse button drag | Starts only on the **ring**: points whose distance from the circle centre is within `geo.band` of the radius, so the gaps between cards count too. Ctrl+click (Mac) counts as right-click. Pointer capture, fling from release velocity, then snap. Context menu is suppressed on the album. |
| Left mouse button | Click on the **centre** card opens the record. Click on any other card brings it to the centre (a second click opens it). Left-drag does nothing (per spec). |
| Touch / pen | Drag/swipe like right-drag; `touch-action: none` on the album. A tap opens the record; a swipe never opens one (click suppressed after >6px movement). |
| Keyboard | ←/→ step one card. Tab focuses real cards (clones are `aria-hidden`, `tabindex=-1`) and brings them to centre. Enter opens. |
| Modifier click | Cmd/Ctrl/Shift-click falls through to the browser (open in new tab). |
