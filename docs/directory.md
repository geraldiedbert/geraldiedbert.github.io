# Directory

```
geraldiedbert.github.io/
├─ .github/workflows/
│  ├─ deploy.yml              Build with Bun + Astro, deploy dist/ to GitHub Pages on push to main
│  └─ deploy-backend.yml      Deploy backend/chitchat.py to Modal when backend/ changes
├─ backend/
│  └─ chitchat.py             ChitChat back end on Modal: Whisper transcription + Chatterbox voice cloning
├─ design/references/         Design references (not part of the build)
│  ├─ album-gallery.png       Album state
│  ├─ album-highlight.png     Record state
│  └─ linear-blog.html (+_files/)  Post layout reference (saved web page)
├─ docs/
│  ├─ todo.md                 Product plan and progress checklist
│  ├─ architecture.md         Stack and the reasoning behind it
│  ├─ directory.md            This file
│  ├─ dependencies.md         Toolchain + packages, and how to recreate the project
│  └─ chitchat.md             ChitChat tool: setup, usage, reference sources
├─ public/                    Copied as-is to the site root
│  └─ favicon.svg             (put cover images in public/covers/)
├─ src/
│  ├─ content/posts/*.md      ONE FILE = ONE CARD + ONE POST. The filename is the URL slug.
│  ├─ content.config.ts       Post frontmatter schema (title, lead, date, order, tone, cover, draft)
│  ├─ site.ts                 Site name, description, default caption lead, GitHub link
│  ├─ motion.ts               All album → record → post animation timings (seconds)
│  ├─ lib/posts.ts            getPosts() (sorted, drafts removed), toneStyle()
│  ├─ layouts/Base.astro      <html> shell: meta, <ClientRouter />, global CSS, top nav
│  ├─ components/Album.astro  Album markup + its scoped styles (cards, caption, hint, progress line)
│  ├─ scripts/album.ts        Album behaviour: geometry, input, record animation, lifecycle (GSAP)
│  ├─ scripts/chitchat.ts     ChitChat page behaviour: calls the Modal back end, recording, tags
│  ├─ pages/
│  │  ├─ index.astro          / → the album
│  │  ├─ posts/[slug].astro   /posts/<slug>/ → linear blog post (one page per Markdown file)
│  │  ├─ chitchat.astro       /chitchat/ → listening-script studio (see docs/chitchat.md)
│  │  └─ 404.astro            /404.html (GitHub Pages uses it for unknown URLs)
│  └─ styles/global.css       Tokens, reset, top nav, .cover style, view-transition keyframes
├─ astro.config.mjs           Site URL, Markdown code theme
├─ tsconfig.json              Astro strict TS preset
├─ package.json               Scripts + the two dependencies
├─ bun.lock                   Exact dependency tree (commit it)
└─ README.md
```

Generated and ignored (see `.gitignore`): `node_modules/`, `dist/` (build output), `.astro/` (generated types).

## Where to change things

| I want to… | Edit |
|---|---|
| Add / edit a post | `src/content/posts/<slug>.md` |
| Change card order | `order:` in each post's frontmatter |
| Use a photo as a cover | Put it in `public/covers/` and set `cover: /covers/<file>` |
| Change colours / fonts / spacing | `:root` tokens in `src/styles/global.css` |
| Change the album's look | `<style>` in `src/components/Album.astro` |
| Change wheel size, spacing, feel | `measure()` (size, spacing) and `EASE` / `EASE_DRAG` (glide feel) in `src/scripts/album.ts` |
| Change the post layout | `src/pages/posts/[slug].astro` |
| Change the nav | `src/layouts/Base.astro` |
| Change ChitChat's page / behaviour | `src/pages/chitchat.astro` / `src/scripts/chitchat.ts` |
| Change ChitChat's back end (GPU, gaps, pauses) | settings at the top of `backend/chitchat.py` (push to redeploy) |
| Make the open animation faster / slower | `src/motion.ts` (one place for every duration) |
| Change the album → post animation itself | `open()` in `album.ts` + `articleAnim` in `[slug].astro` + keyframes in `global.css` |
