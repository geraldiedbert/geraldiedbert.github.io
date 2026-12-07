# Front Page Plan: Album → Record → Post

Site: `geraldiedbert.github.io` (GitHub Pages)
References: `design/references/`
Related docs: [architecture.md](architecture.md) · [directory.md](directory.md) · [dependencies.md](dependencies.md)

## Vocabulary

| Term       | Meaning                                                                 |
|------------|-------------------------------------------------------------------------|
| **Album**  | The circular gallery of cards on the front page.                        |
| **Card**   | One item in the album (cover + title/caption). One Markdown post = one card. |
| **Record** | A single card shown on its own after the user clicks into it.           |
| **Post**   | The long-form linear blog page a record opens into.                     |

## The three states

### 1. Album (front page) ✅
Reference: `design/references/album-gallery.png` · Code: `src/components/Album.astro`, `src/scripts/album.ts`

- [x] Cards sit on a large circle; only the top arc is visible, edge cards tilt with the curve.
- [x] Centre card is "active"; caption at the bottom centre (muted lead line + title).
- [x] Near-white background, mono uppercase nav at top centre, thin vertical progress line on the right.
- [x] The album loops infinitely in both directions (cards are cloned when there are too few to fill
      the arc; the progress line wraps around instead of jumping back to the top).
- [x] **Scroll** rotates the wheel: trackpad sideways swipe *and* mouse wheel (one notch = one card).
      The page itself never scrolls.
- [x] **Right-click and drag** (or Ctrl+click on a Mac) anywhere on the **ring** of cards, including the
      gaps between them; context menu suppressed on the album.
- [x] **Touch swipe** on mobile.
- [x] Inertia + snapping so a card always settles in the centre.
- [x] Left/right arrow keys; Tab focuses cards and brings them to the centre.

### 2. Record (click into a card) ✅
Reference: `design/references/album-highlight.png`

- [x] Only the **centre** card opens. Clicking an off-centre card just brings it to the centre;
      a second click opens it.
- [x] Opening: the other cards fly outward along the circle and fade, and the record grows slightly.
- [x] Caption updates to the record's title.

### 3. Post (record → linear blog) ✅
Reference: `design/references/linear-blog.html` · Code: `src/pages/posts/[slug].astro`

- [x] After a short hold, the record morphs to a small cover at the **top-middle** (View Transition),
      and the article rises in below it.
- [x] Linear blog layout: lead, title, author · date, Markdown body at a 624px reading width.
- [x] Normal vertical scrolling.
- [x] Back: browser Back, the top-middle cover, or the footer link → album, restored to the same
      card, with the cover morphing back into the wheel.

## State flow

```
Album ──click centre card──▶ Record ──(auto, ~0.45s hold)──▶ Post (/posts/<slug>/)
  ▲                                                     │
  └────────── Back / click top-middle cover ────────────┘
```

## Content model (per card / post)

`src/content/posts/<slug>.md`:

```yaml
---
title: Architecture          # required
lead: "Notes and writing on" # optional, falls back to src/site.ts defaultLead
date: 2026-12-07             # required
order: 2                     # optional, album order (ascending)
tone: ['#b9b6c6', '#5e5a72'] # optional, generated cover colours
cover: /covers/arch.jpg      # optional, image in public/ (replaces the gradient)
draft: false                 # optional, true hides it
---
```

## Build phases

1. [x] **Architecture**: Bun + Astro + plain CSS + GSAP. See [architecture.md](architecture.md).
2. [x] **Album**: circular layout, input, snapping, caption.
3. [x] **Record**: click to isolate a card.
4. [x] **Post**: transition to top-middle, linear blog layout, URLs, back navigation.
5. [ ] **Polish**
   - [ ] Replace the placeholder posts with real writing and real cover images.
   - [ ] Test on real touch devices (iOS Safari, Android Chrome).
   - [ ] Decide on top nav sections (currently: Album, GitHub).
   - [ ] Image pipeline: use `astro:assets` if covers become large photos.
   - [ ] Optional: RSS feed, OG images, dark mode.

## Open questions

- **Left-click drag:** currently only right-click drags (as specified), and a plain left click opens
  the record. Should left-click drag also be allowed?
- **Record → Post timing:** currently automatic after a ~0.45s hold. Change to a second click?
- What should the top nav contain beyond Album / GitHub?
