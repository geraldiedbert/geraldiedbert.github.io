---
title: Building this site
lead: A note on
date: 2026-12-07
order: 1
tone: ['#c9d1bd', '#7d8b6a']
---

This site is an **album**. Each card is a **record**, and opening one turns the page into a post you can read from top to bottom.

## The album

The cards sit on a large circle, and only its top arc fits on the screen. Scroll with a trackpad or mouse wheel, right-click and drag anywhere on the ring, or swipe on a phone. Click a card to bring it to the centre, then click again to open it. The wheel snaps so one card always sits in the centre, and it loops forever.

## The stack

- **Astro** turns Markdown files into static HTML at build time.
- **GSAP** drives the wheel. Every input tweens a single number, the wheel's position, and one ticker writes the card transforms from it.
- **View transitions** carry the chosen cover from the album to the top of this page.
- **Bun** installs and runs everything, and **GitHub Actions** publishes the result to GitHub Pages.

There are two runtime dependencies and no UI framework.

## Writing a post

Add a Markdown file to `src/content/posts/`:

```md
---
title: Architecture
date: 2026-12-07
tone: ['#b8b4c4', '#5d5870']
---

Write here.
```

It shows up as a new card in the album and as a page at `/posts/<file-name>/`.
