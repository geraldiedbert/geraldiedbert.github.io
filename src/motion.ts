/**
 * Album → record → post timings, in seconds. Change the feel of the open animation here.
 *
 *   click ─┬─ cards fly out (flyOut) ─────┐
 *          └─ record grows (grow) ────────┴─ hold ─▶ navigate ─┬─ cover morphs to top (morph)
 *                                                               └─ article rises in (articleIn)
 *
 * The post page starts downloading on click, so it's ready by the time the album hands over.
 */
export const motion = {
  /** Other cards fly outward along the circle and fade. */
  flyOut: 0.35,
  /** The record grows in place. */
  grow: 0.35,
  /** Pause on the record alone before the page changes. 0 = go straight on. */
  hold: 0.08,
  /** Record morphs into the small cover at the top-middle of the post. */
  morph: 0.45,
  /** Article fades/rises in under the cover. */
  articleIn: 0.45,
  articleInDelay: 0.05,
  /** Album fades out as the post comes in. */
  albumOut: 0.2,
  /** Going back: article sinks out. */
  articleOut: 0.25,
};
