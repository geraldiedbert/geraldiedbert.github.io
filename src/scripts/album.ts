/**
 * Album: a wheel of cards arranged on a large circle whose top arc crosses the viewport.
 *
 * Model
 *   - `state.pos` is a float in "card units": 0 = card 0 centred, 1.5 = halfway between 1 and 2.
 *   - Each card k sits at angle (k - pos) * step around the circle centre, wrapped so the
 *     wheel loops. If there are too few posts to fill the visible arc, cards are cloned.
 *   - One gsap.ticker callback writes every card's transform from `state`; all input
 *     (wheel, right-drag, touch, keys) only tweens `state.pos`.
 *
 * Lifecycle (Astro ClientRouter swaps pages without a reload)
 *   - init on astro:after-swap (before the new view-transition snapshot) and astro:page-load,
 *     destroy on astro:before-swap.
 */
import { gsap } from 'gsap';
import { navigate } from 'astro:transitions/client';

const STORAGE_KEY = 'album:slug';
const MIN_ARC_DEG = 230; // the wheel must cover at least this much of the circle before looping
const HIDE_BEYOND_DEG = 100; // cards further than this from the top are hidden

type CardFx = { angle: number; radius: number; scale: number; opacity: number };
type Card = { el: HTMLAnchorElement; index: number; fx: CardFx };

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mod = (n: number, m: number) => ((n % m) + m) % m;
/** Shortest signed distance from `from` to `to` on a loop of length m. */
const wrapDelta = (to: number, from: number, m: number) => mod(to - from + m / 2, m) - m / 2;

function readStoredSlug(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeSlug(slug: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, slug);
  } catch {
    /* storage unavailable: album just starts at the first card */
  }
}

function mount(root: HTMLElement) {
  const wheel = root.querySelector<HTMLElement>('[data-wheel]')!;
  const leadEl = root.querySelector<HTMLElement>('[data-caption-lead]');
  const titleEl = root.querySelector<HTMLElement>('[data-caption-title]');
  const progressEls = [...root.querySelectorAll<HTMLElement>('[data-progress]')];
  const originals = [...wheel.querySelectorAll<HTMLAnchorElement>('[data-card]')];
  const count = originals.length;
  if (count === 0) return { root, destroy() {} };

  let cards: Card[] = [];
  // cy: circle centre (px from top of the album). band: half-thickness of the draggable ring.
  const geo = { radius: 800, stepDeg: 18, spacing: 300, cy: 1200, band: 160 };
  const state = { pos: 0 };
  let target = 0;
  let activeLogical = -1;
  let opening = false;

  // ---------------------------------------------------------------- geometry

  function measure() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.round(Math.min(240, Math.max(132, vw * 0.115)));
    const cardH = Math.round(cardW * 1.35);
    geo.radius = Math.max(vw * 0.65, 640);
    // Reference spacing is ~1.7 card widths; tighten on phones so neighbours stay in view.
    geo.spacing = cardW * (vw < 640 ? 1.3 : 1.72);
    geo.stepDeg = (geo.spacing / geo.radius) * (180 / Math.PI);
    const centreY = Math.min(vh * 0.47, vh - cardH * 1.5);
    geo.cy = centreY + geo.radius;
    geo.band = cardH * 0.75; // a little thicker than the cards themselves
    root.style.setProperty('--card-w', `${cardW}px`);
    root.style.setProperty('--card-h', `${cardH}px`);
    root.style.setProperty('--cy', `${geo.cy}px`);
  }

  /** Clone the originals until the wheel covers MIN_ARC_DEG, so looping never shows a gap. */
  function buildCards() {
    const copies = Math.max(1, Math.ceil(MIN_ARC_DEG / (count * geo.stepDeg)));
    if (cards.length === count * copies) return;
    const oldTotal = cards.length || count;
    wheel.querySelectorAll('[data-clone]').forEach((n) => n.remove());
    const els = [...originals];
    for (let c = 1; c < copies; c++) {
      for (const o of originals) {
        const clone = o.cloneNode(true) as HTMLAnchorElement;
        clone.dataset.clone = '';
        clone.tabIndex = -1;
        clone.setAttribute('aria-hidden', 'true');
        wheel.append(clone);
        els.push(clone);
      }
    }
    cards = els.map((el, index) => ({
      el,
      index,
      fx: { angle: 0, radius: 0, scale: 1, opacity: 1 },
    }));
    // Keep showing the same post after a rebuild.
    const logical = mod(Math.round(state.pos), oldTotal) % count;
    state.pos = target = logical;
  }

  // ---------------------------------------------------------------- render

  function render() {
    const total = cards.length;
    for (const card of cards) {
      const rel = wrapDelta(card.index, state.pos, total);
      const angle = rel * geo.stepDeg + card.fx.angle;
      const visible = Math.abs(angle) < HIDE_BEYOND_DEG && card.fx.opacity > 0.001;
      const s = card.el.style;
      s.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      s.transform = `rotate(${angle}deg) translateY(${-(geo.radius + card.fx.radius)}px) scale(${card.fx.scale})`;
      s.opacity = String(card.fx.opacity);
      s.zIndex = String(1000 - Math.round(Math.abs(rel) * 10));
    }

    // Progress line loops with the wheel: a second segment enters from the top as the first leaves.
    const p = mod(state.pos, count);
    if (progressEls[0]) progressEls[0].style.transform = `translateY(${p * 100}%)`;
    if (progressEls[1]) progressEls[1].style.transform = `translateY(${(p - count) * 100}%)`;

    const logical = mod(Math.round(state.pos), total) % count;
    if (logical !== activeLogical) setActive(logical);
  }

  function setActive(logical: number) {
    const first = activeLogical === -1;
    activeLogical = logical;
    const el = originals[logical];
    if (!leadEl || !titleEl) return;
    leadEl.textContent = el.dataset.lead ?? '';
    titleEl.textContent = el.dataset.title ?? '';
    if (!first && !reduceMotion()) {
      gsap.fromTo(titleEl, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', overwrite: true });
    }
  }

  // ---------------------------------------------------------------- movement

  function glideTo(next: number, duration = 0.8, ease = 'power3.out') {
    target = next;
    gsap.to(state, { pos: next, duration: reduceMotion() ? 0 : duration, ease, overwrite: true });
  }

  let snapTimer = 0;
  let lastDir = 0;
  /** Snap to a card, leaning towards the direction of travel so one mouse-wheel notch moves one card. */
  function scheduleSnap(delay = 140) {
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => {
      const lean = 0.15;
      const snapped = lastDir > 0 ? Math.ceil(target - lean) : lastDir < 0 ? Math.floor(target + lean) : Math.round(target);
      glideTo(snapped, 0.6);
    }, delay);
  }

  /** Nearest instance (original or clone) of card `index` relative to the current position. */
  function nearest(index: number) {
    return state.pos + wrapDelta(index, state.pos, cards.length);
  }

  // ---------------------------------------------------------------- input: wheel

  function onWheel(e: WheelEvent) {
    e.preventDefault(); // the album page never scrolls; also blocks swipe-to-go-back
    if (opening) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerWidth : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    // Trackpads swipe sideways (deltaX); mouse wheels only scroll vertically (deltaY).
    // Use whichever axis dominates, so both turn the wheel. Wheel down / swipe left = next card.
    const d = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    if (d === 0) return;
    lastDir = Math.sign(d);
    glideTo(target + d / geo.spacing, 0.7);
    scheduleSnap();
  }

  // ---------------------------------------------------------------- input: right-drag & touch

  let drag: { id: number; x: number; pos: number; moved: boolean; samples: { x: number; t: number }[] } | null = null;
  let suppressClick = false;

  /** True when a point lies on the ring of cards (the circle band), including the gaps between cards. */
  function onRing(x: number, y: number) {
    const r = root.getBoundingClientRect();
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + geo.cy));
    return Math.abs(d - geo.radius) <= geo.band;
  }

  function onPointerDown(e: PointerEvent) {
    if (opening) return;
    if (e.pointerType === 'mouse') {
      // Desktop: secondary button (right-click, or Ctrl+click on a Mac), anywhere on the ring.
      const secondary = e.button === 2 || (e.button === 0 && e.ctrlKey);
      if (!secondary || !onRing(e.clientX, e.clientY)) return;
    }
    // Touch / pen: any contact anywhere on the album.
    drag = { id: e.pointerId, x: e.clientX, pos: target, moved: false, samples: [{ x: e.clientX, t: e.timeStamp }] };
    root.setPointerCapture(e.pointerId);
    root.classList.add('is-dragging');
    window.clearTimeout(snapTimer);
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    drag.samples.push({ x: e.clientX, t: e.timeStamp });
    if (drag.samples.length > 5) drag.samples.shift();
    // Ring drag feels like turning a wheel: horizontal movement drives it.
    glideTo(drag.pos - dx / geo.spacing, 0.25, 'power2.out');
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const { samples, moved } = drag;
    drag = null;
    root.classList.remove('is-dragging');
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    if (moved) {
      suppressClick = true;
      window.setTimeout(() => (suppressClick = false), 50);
    }
    // Fling: project the release velocity forward, then snap to a card.
    const a = samples[0];
    const b = samples[samples.length - 1];
    const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0; // px per ms
    const projected = target - (v * 280) / geo.spacing;
    glideTo(Math.round(projected), 0.9);
  }

  const onContextMenu = (e: Event) => e.preventDefault();

  // ---------------------------------------------------------------- input: keyboard & focus

  function onKey(e: KeyboardEvent) {
    if (opening || e.altKey || e.ctrlKey || e.metaKey) return;
    window.clearTimeout(snapTimer);
    if (e.key === 'ArrowRight') glideTo(Math.round(target) + 1, 0.6);
    else if (e.key === 'ArrowLeft') glideTo(Math.round(target) - 1, 0.6);
    else return;
    e.preventDefault();
  }

  function onFocusIn(e: FocusEvent) {
    const card = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-card]');
    if (!card || opening) return;
    glideTo(nearest(Number(card.dataset.index)), 0.6);
  }

  // ---------------------------------------------------------------- open: album -> record -> post

  function onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-card]');
    if (!el) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // allow open-in-new-tab
    e.preventDefault();
    if (suppressClick || opening) return;
    const card = cards.find((c) => c.el === el);
    if (!card) return;
    // Only the centre card opens. Any other card is brought to the centre first;
    // a second click then opens it.
    const dest = nearest(card.index);
    const isCentre = Math.round(dest) === Math.round(target) && Math.abs(state.pos - dest) < 0.5;
    if (isCentre) open(card);
    else {
      window.clearTimeout(snapTimer);
      lastDir = 0;
      glideTo(Math.round(dest), 0.7);
    }
  }

  function open(chosen: Card) {
    opening = true;
    window.clearTimeout(snapTimer);
    const slug = chosen.el.dataset.slug!;
    storeSlug(slug);

    const fast = reduceMotion();
    const dest = nearest(chosen.index);
    const tl = gsap.timeline({
      defaults: { ease: 'power3.inOut' },
      onComplete: () => {
        // Hand the chosen cover to the view transition: it morphs into the post header.
        cards.forEach((c) => (c.el.style.viewTransitionName = ''));
        chosen.el.style.viewTransitionName = `cover-${slug}`;
        navigate(chosen.el.href);
      },
    });

    // 1. Bring the chosen card to the top of the wheel.
    tl.to(state, { pos: dest, duration: fast ? 0 : Math.min(0.9, 0.35 + Math.abs(dest - state.pos) * 0.12) });
    target = dest;

    // 2. Everything else flies outward along the circle and fades: the record stands alone.
    for (const c of cards) {
      if (c === chosen) continue;
      const side = Math.sign(wrapDelta(c.index, dest, cards.length)) || 1;
      tl.to(c.fx, { angle: side * 24, opacity: 0, duration: fast ? 0 : 0.7, ease: 'power2.in' }, fast ? 0 : 0.1);
    }

    // 3. The record straightens (pos lands on it) and grows slightly.
    tl.to(chosen.fx, { scale: 1.2, duration: fast ? 0 : 0.8 }, fast ? 0 : 0.15);

    // 4. Hold on the record for a beat before the page transforms.
    tl.to({}, { duration: fast ? 0 : 0.45 });
  }

  // ---------------------------------------------------------------- setup / teardown

  function onResize() {
    measure();
    buildCards();
    render();
  }

  measure();
  buildCards();

  // Returning from a post: start on that post, and let its cover morph back into place.
  const stored = readStoredSlug();
  const back = stored ? originals.findIndex((o) => o.dataset.slug === stored) : -1;
  if (back >= 0) {
    state.pos = target = back;
    originals[back].style.viewTransitionName = `cover-${stored}`;
  }
  render();

  gsap.ticker.add(render);
  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerUp);
  root.addEventListener('contextmenu', onContextMenu);
  root.addEventListener('click', onClick);
  root.addEventListener('focusin', onFocusIn);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);

  return {
    root,
    destroy() {
      gsap.ticker.remove(render);
      gsap.killTweensOf(state);
      cards.forEach((c) => gsap.killTweensOf(c.fx));
      window.clearTimeout(snapTimer);
      root.classList.remove('is-dragging');
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', onPointerUp);
      root.removeEventListener('pointercancel', onPointerUp);
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('click', onClick);
      root.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    },
  };
}

// ------------------------------------------------------------------ Astro lifecycle

let current: ReturnType<typeof mount> | null = null;

function init() {
  const root = document.querySelector<HTMLElement>('[data-album]');
  if (!root || current?.root === root) return;
  current?.destroy();
  current = mount(root);
}

function teardown() {
  current?.destroy();
  current = null;
}

document.addEventListener('astro:after-swap', init);
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', teardown);
init();
