/**
 * Album: a wheel of cards arranged on a large circle whose top arc crosses the viewport.
 *
 * Model
 *   - `state.pos` is a float in "card units": 0 = card 0 centred, 1.5 = halfway between 1 and 2.
 *   - Each card k sits at angle (k - pos) * step around the circle centre, wrapped so the
 *     wheel loops. If there are too few posts to fill the visible arc, cards are cloned.
 *   - All input (wheel, right-drag, touch, keys, clicks) only moves `target`. One gsap.ticker
 *     callback eases `state.pos` towards `target` every frame (exponential smoothing), then
 *     writes every card's transform. Because the easing never restarts, retargeting mid-motion
 *     (a new wheel event, the snap, a fling) stays one continuous glide with no stop-and-go.
 *   - `pos` and `target` are never wrapped or reset, so the loop has no seam.
 *
 * Lifecycle (Astro ClientRouter swaps pages without a reload)
 *   - init on astro:after-swap (before the new view-transition snapshot) and astro:page-load,
 *     destroy on astro:before-swap.
 */
import { gsap } from 'gsap';
import { navigate } from 'astro:transitions/client';
import { prefetch } from 'astro:prefetch';
import { motion } from '../motion';

const STORAGE_KEY = 'album:slug';
const MIN_ARC_DEG = 230; // the wheel must cover at least this much of the circle before looping
const HIDE_BEYOND_DEG = 100; // cards further than this from the top are hidden
const EASE = 0.1; // fraction of the remaining distance covered per 60fps frame (wheel, keys, snap)
const EASE_DRAG = 0.3; // tighter follow while a pointer is dragging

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
    // Ease pos towards target, frame-rate independent.
    if (reduceMotion()) state.pos = target;
    else {
      // deltaRatio is NaN before the ticker's first tick; clamp so a stalled tab can't overshoot.
      const ratio = gsap.ticker.deltaRatio(60);
      const frames = Number.isFinite(ratio) ? Math.min(Math.max(ratio, 0), 4) : 1;
      const k = 1 - Math.pow(1 - (drag ? EASE_DRAG : EASE), frames);
      state.pos += (target - state.pos) * k;
      if (Math.abs(target - state.pos) < 1e-4) state.pos = target;
    }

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

  function glideTo(next: number) {
    target = next;
  }

  let snapTimer = 0;
  let lastDir = 0;
  // A "burst" is one run of wheel events with no pause longer than the snap delay.
  let burst: { start: number } | null = null;

  /**
   * Snap to a card once the wheel goes quiet, leaning towards the direction of travel.
   * A burst always moves at least one card, so one notch = one card even for tiny deltas.
   */
  function scheduleSnap(delay = 140) {
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => {
      const lean = 0.15;
      let snapped = lastDir > 0 ? Math.ceil(target - lean) : lastDir < 0 ? Math.floor(target + lean) : Math.round(target);
      if (burst && snapped === burst.start && lastDir !== 0) snapped += lastDir;
      burst = null;
      glideTo(snapped);
    }, delay);
  }

  // ---------------------------------------------------------------- input: wheel

  function onWheel(e: WheelEvent) {
    e.preventDefault(); // the album page never scrolls; also blocks swipe-to-go-back
    if (opening) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerWidth : 1;
    // Vertical scrolling only (mouse wheel, two-finger up/down). Sideways swipes are ignored
    // on purpose. Scroll down = next card.
    const d = e.deltaY * unit;
    if (d === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    burst ??= { start: Math.round(target) };
    lastDir = Math.sign(d);
    glideTo(target + d / geo.spacing);
    scheduleSnap();
  }

  // ---------------------------------------------------------------- input: ring drag & touch

  // `active` turns true once the pointer has moved past DRAG_THRESHOLD; until then a press is
  // still a potential click.
  const DRAG_THRESHOLD = 6;
  let drag: {
    id: number;
    x: number;
    pos: number;
    active: boolean;
    samples: { x: number; t: number }[];
  } | null = null;
  let suppressClick = false;

  /** True when a point lies on the ring of cards (the circle band), including the gaps between cards. */
  function onRing(x: number, y: number) {
    const r = root.getBoundingClientRect();
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + geo.cy));
    return Math.abs(d - geo.radius) <= geo.band;
  }

  function onPointerDown(e: PointerEvent) {
    if (opening) return;
    // Mouse: any button (left, right, Ctrl+click), but only on the ring of cards, gaps included.
    // Touch / pen: anywhere on the album.
    if (e.pointerType === 'mouse' && (e.button > 2 || e.button === 1 || !onRing(e.clientX, e.clientY))) return;
    drag = { id: e.pointerId, x: e.clientX, pos: target, active: false, samples: [{ x: e.clientX, t: e.timeStamp }] };
  }

  function onPointerMove(e: PointerEvent) {
    if (e.pointerType === 'mouse' && !drag) {
      root.classList.toggle('on-ring', onRing(e.clientX, e.clientY));
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return;
      // Became a drag: capture now (not on press, so a plain click still reaches the card).
      drag.active = true;
      drag.x = e.clientX;
      drag.pos = target;
      root.setPointerCapture(e.pointerId);
      root.classList.add('is-dragging');
      window.clearTimeout(snapTimer);
      return;
    }
    drag.samples.push({ x: e.clientX, t: e.timeStamp });
    if (drag.samples.length > 5) drag.samples.shift();
    // Ring drag feels like turning a wheel: horizontal movement drives it.
    glideTo(drag.pos - dx / geo.spacing);
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const { samples, active } = drag;
    drag = null;
    if (!active) return; // it was a click; let the click handler deal with it
    root.classList.remove('is-dragging');
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    suppressClick = true;
    window.setTimeout(() => (suppressClick = false), 50);
    // Fling: project the release velocity forward, then snap to a card.
    const a = samples[0];
    const b = samples[samples.length - 1];
    const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0; // px per ms
    const projected = target - (v * 280) / geo.spacing;
    glideTo(Math.round(projected));
  }

  const onContextMenu = (e: Event) => e.preventDefault();
  // Cards are links: stop the browser's native link drag (ghost image) from hijacking a ring drag.
  const onDragStart = (e: Event) => e.preventDefault();

  // ---------------------------------------------------------------- input: keyboard & focus

  function onKey(e: KeyboardEvent) {
    if (opening || e.altKey || e.ctrlKey || e.metaKey) return;
    window.clearTimeout(snapTimer);
    if (e.key === 'ArrowRight') glideTo(Math.round(target) + 1);
    else if (e.key === 'ArrowLeft') glideTo(Math.round(target) - 1);
    else return;
    e.preventDefault();
  }

  function onFocusIn(e: FocusEvent) {
    const card = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-card]');
    // Keyboard focus only: a mouse press also focuses the link, and the click handler owns that.
    if (!card || opening || !card.matches(':focus-visible')) return;
    glideTo(Math.round(target) + Math.round(wrapDelta(Number(card.dataset.index), target, cards.length)));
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
    const total = cards.length;
    const settled = Math.abs(target - state.pos) < 0.35;
    const isTarget = Math.abs(wrapDelta(card.index, target, total)) < 0.5;
    if (settled && isTarget) return open(card);
    // Step by how far the card is from the centre *as drawn*, but add it to the target rather
    // than the (lagging) drawn position. Rapid clicks then keep stepping the same way instead of
    // recomputing from a mid-motion position, which used to send the wheel backwards.
    const steps = Math.round(wrapDelta(card.index, state.pos, total));
    if (steps === 0) return;
    window.clearTimeout(snapTimer);
    lastDir = 0;
    glideTo(Math.round(target) + steps);
  }

  function open(chosen: Card) {
    opening = true;
    window.clearTimeout(snapTimer);
    const slug = chosen.el.dataset.slug!;
    storeSlug(slug);
    prefetch(chosen.el.href, { ignoreSlowConnection: true }); // download the post during the animation

    const fast = reduceMotion();
    const tl = gsap.timeline({
      defaults: { ease: 'power3.inOut' },
      onComplete: () => {
        // Hand the chosen cover to the view transition: it morphs into the post header.
        cards.forEach((c) => (c.el.style.viewTransitionName = ''));
        chosen.el.style.viewTransitionName = `cover-${slug}`;
        navigate(chosen.el.href);
      },
    });

    // 1. Bring the chosen card to the top of the wheel (the ticker eases pos there).
    const dest = Math.round(target) + Math.round(wrapDelta(chosen.index, target, cards.length));
    glideTo(dest);

    // 2. Everything else flies outward along the circle and fades: the record stands alone.
    for (const c of cards) {
      if (c === chosen) continue;
      const side = Math.sign(wrapDelta(c.index, dest, cards.length)) || 1;
      tl.to(c.fx, { angle: side * 24, opacity: 0, duration: fast ? 0 : motion.flyOut, ease: 'power2.in' }, 0);
    }

    // 3. The record straightens (pos lands on it) and grows slightly.
    tl.to(chosen.fx, { scale: 1.2, duration: fast ? 0 : motion.grow, ease: 'power2.out' }, 0);

    // 4. Hold on the record for a beat before the page transforms.
    tl.to({}, { duration: fast ? 0 : motion.hold });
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
  root.addEventListener('dragstart', onDragStart);
  root.addEventListener('click', onClick);
  root.addEventListener('focusin', onFocusIn);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);

  return {
    root,
    destroy() {
      gsap.ticker.remove(render);
      cards.forEach((c) => gsap.killTweensOf(c.fx));
      window.clearTimeout(snapTimer);
      root.classList.remove('is-dragging', 'on-ring');
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', onPointerUp);
      root.removeEventListener('pointercancel', onPointerUp);
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('dragstart', onDragStart);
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
