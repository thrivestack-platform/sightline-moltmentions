// How the report template reads a visibility score, as a fraction from 0 to 1:
// Weak below 0.4, Mixed from 0.4 to 0.7, Strong from 0.7. `kind` names the colour token
// (bad, mid, good) the style sheet already has.
export function tier(visibility) {
  const v = typeof visibility === "number" ? visibility : 0;
  if (v >= 0.7) return { label: "Strong", kind: "good" };
  if (v >= 0.4) return { label: "Mixed", kind: "mid" };
  return { label: "Weak", kind: "bad" };
}

// Where the round marker sits on the half-circle gauge (a 200 by 112 box, radius 80, centre 100,100).
// 0 is the left end of the arc, 1 the right end.
export function gaugeNeedle(visibility) {
  const v = Math.min(1, Math.max(0, typeof visibility === "number" ? visibility : 0));
  const angle = Math.PI * (1 - v);
  return { cx: 100 + 80 * Math.cos(angle), cy: 100 - 80 * Math.sin(angle) };
}
