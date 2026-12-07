# Front Page Plan: Album → Record → Blog

Site: `geraldiedbert.github.io` (GitHub Pages)
References: `design/references/`

## Vocabulary

| Term       | Meaning                                                                 |
|------------|-------------------------------------------------------------------------|
| **Album**  | The circular gallery of cards on the front page.                        |
| **Card**   | One item in the album (image + title/caption).                          |
| **Record** | A single card shown on its own after the user clicks into it.           |
| **Post**   | The long-form linear blog page a record opens into.                     |

## The three states

### 1. Album (front page)
Reference: `design/references/album-gallery.png`

- Cards sit along a large circle (a wheel). Only the top arc shows, so the cards fan
  out across the viewport. Cards near the edges are rotated to follow the curve, and
  the centre card stands upright.
- The card in the centre is the "active" one. Its caption appears at the bottom
  centre (a muted lead-in line plus the card title, e.g. *"AI is changing the way we
  approach" / "Agriculture"*).
- Light, near-white background with lots of empty space. A minimal mono uppercase
  section nav at the top centre, and a thin vertical progress line on the right edge.
- The album loops: rotating past the last card brings back the first.

**Ways to move through the album**
- **Horizontal scroll** (trackpad swipe or shift+wheel) rotates the wheel.
  Vertical scroll does **not** move the album.
- **Right-click and drag** (desktop only) rotates the wheel. The browser context menu
  is suppressed on the album.
- **Touch swipe** left/right on mobile (implied by "desktop only" for drag).
- Movement has inertia/easing and snaps so a card always settles in the centre.
- *Suggested:* left/right arrow keys, for accessibility.

### 2. Record (click into a card)
Reference: `design/references/album-highlight.png`

- Clicking a card makes it the record: the other cards animate away (fade/fly off
  along the circle), and the clicked card straightens to 0° and settles in the
  centre of the screen.
- The caption at the bottom updates to that record's title.
- The top nav and progress line stay.

### 3. Post (record → linear blog)
Reference: `design/references/linear-blog.html`

- An animation moves the album/record up to the **top-middle** of the page, where it
  becomes a small header element.
- The rest of the page turns into a linear, readable blog layout below it: title,
  author · date, long-form body with section headings, images, and normal vertical
  scrolling.
- Vertical scroll is enabled in this state (unlike the album).
- A way back to the album (click the top-middle album, a back button, or browser
  Back) reverses the animation.

## State flow

```
Album ──click card──▶ Record ──(auto / click)──▶ Post
  ▲                                               │
  └──────────── back / click header album ────────┘
```

Each state should have its own URL (e.g. `/`, `/#/record/<slug>` or `/posts/<slug>/`)
so posts can be linked to directly and browser Back/Forward work.

## Content model (per card / post)

```yaml
slug: architecture
title: Architecture
lead: "AI is changing the way we approach"   # caption lead-in
cover: /assets/covers/architecture.jpg       # card image (portrait ~3:4, rounded corners)
date: 2026-12-07
body: post.md                                # long-form content for the Post state
```

## Build phases

1. **Architecture**: choose the stack and how posts are written (next step).
2. **Album**: circular layout, horizontal-scroll + right-drag + touch input, snapping, caption.
3. **Record**: click to isolate a card, and the reverse animation.
4. **Post**: transition to the top-middle header, linear blog layout, routing/URLs.
5. **Polish**: mobile, reduced-motion fallback, keyboard nav, performance (image sizes, lazy loading).

## Open questions

- **Right-click drag:** right-click is normally the context menu. Should left-click
  drag also work, with a plain click (no movement) still opening the record?
- Does Record → Post happen automatically after a beat, or on a second click/scroll?
- What should the top nav sections be (they're placeholders in the reference)?
- Where do the existing pages (`notes.html`, `restaurants.html`, the marquee tests) fit in?
