export interface Layer {
  id: string;
  name: string;
  topTwt: number; // ms (top horizon)
  velocity: number; // m/s interval velocity
  color: string;
  uncertaintyPct?: number; // % velocity uncertainty
}

export interface ConvertedHorizon {
  id: string;
  name: string;
  twt: number; // ms
  depth: number; // m
  velocity: number; // m/s
  thickness: number; // m
  depthErrorM: number; // ±m
  depthErrorPct: number; // %
  color: string;
}

/**
 * Standard interval velocity TWT->Depth conversion.
 * z_i = z_{i-1} + V_i * (TWT_i - TWT_{i-1}) / (2 * 1000)
 */
export function convertLayers(layers: Layer[]): ConvertedHorizon[] {
  const sorted = [...layers].sort((a, b) => a.topTwt - b.topTwt);
  const out: ConvertedHorizon[] = [];
  let prevDepth = 0;
  let prevTwt = 0;
  let prevErr = 0;
  for (let i = 0; i < sorted.length; i++) {
    const layer = sorted[i];
    const dt = layer.topTwt - prevTwt; // ms
    // velocity used to reach this top is the previous layer's velocity
    const vUsed = i === 0 ? layer.velocity : sorted[i - 1].velocity;
    const thickness = (vUsed * dt) / (2 * 1000);
    const depth = prevDepth + thickness;
    const uPct = (i === 0 ? layer.uncertaintyPct : sorted[i - 1].uncertaintyPct) ?? 5;
    const err = prevErr + Math.abs(thickness) * (uPct / 100);
    out.push({
      id: layer.id,
      name: layer.name,
      twt: layer.topTwt,
      depth,
      velocity: layer.velocity,
      thickness,
      depthErrorM: err,
      depthErrorPct: depth > 0 ? (err / depth) * 100 : 0,
      color: layer.color,
    });
    prevDepth = depth;
    prevTwt = layer.topTwt;
    prevErr = err;
  }
  return out;
}

/**
 * Sample the depth curve at uniform steps and exact layer boundaries.
 */
export function buildTwtDepthCurve(layers: Layer[], maxTwt: number, step = 5) {
  const horizons = convertLayers(layers);
  const times = new Set([0, maxTwt]);
  for (let t = step; t < maxTwt; t += step) times.add(t);
  for (const horizon of horizons) {
    if (horizon.twt >= 0 && horizon.twt <= maxTwt) times.add(horizon.twt);
  }
  return [...times].sort((a, b) => a - b).map((twt) => ({
    twt,
    depth: depthAtTwt(horizons, twt) ?? 1500 * twt / 2000,
  }));
}

/**
 * Dix equation: convert RMS velocities at successive times to interval velocities.
 * V_int^2 = (V2^2 * t2 - V1^2 * t1) / (t2 - t1)
 * Times in ms, velocities in m/s.
 */
export interface RmsPick {
  twt: number; // ms
  vrms: number; // m/s
}
export function dixIntervalVelocities(picks: RmsPick[]): { topTwt: number; vint: number }[] {
  const s = [...picks].sort((a, b) => a.twt - b.twt);
  const out: { topTwt: number; vint: number }[] = [];
  for (let i = 0; i < s.length; i++) {
    if (i === 0) {
      out.push({ topTwt: 0, vint: s[i].vrms });
      continue;
    }
    const t1 = s[i - 1].twt / 1000;
    const t2 = s[i].twt / 1000;
    const v1 = s[i - 1].vrms;
    const v2 = s[i].vrms;
    const denom = t2 - t1;
    const num = v2 * v2 * t2 - v1 * v1 * t1;
    const vint = denom > 0 && num > 0 ? Math.sqrt(num / denom) : v2;
    out.push({ topTwt: s[i - 1].twt, vint });
  }
  return out;
}

/**
 * Calibrate layer velocities using checkshot data (TWT ms -> Depth m).
 * Returns interval velocities between successive checkshot picks.
 */
export interface CheckshotPick { twt: number; depth: number }
export function checkshotIntervals(picks: CheckshotPick[]): { topTwt: number; vint: number }[] {
  const s = [...picks].sort((a, b) => a.twt - b.twt);
  const out: { topTwt: number; vint: number }[] = [];
  for (let i = 1; i < s.length; i++) {
    const dz = s[i].depth - s[i - 1].depth;
    const dt = (s[i].twt - s[i - 1].twt) / 1000; // s
    const vint = dt > 0 ? (2 * dz) / dt : 0;
    out.push({ topTwt: s[i - 1].twt, vint });
  }
  return out;
}

/** Evaluate piecewise interval velocities at an exact TWT, including between plotted samples. */
export function depthAtTwt(horizons: ConvertedHorizon[], twt: number): number | null {
  for (let i = horizons.length - 1; i >= 0; i--) {
    const horizon = horizons[i];
    if (horizon.twt <= twt) return horizon.depth + horizon.velocity * (twt - horizon.twt) / 2000;
  }
  return horizons.length ? horizons[0].velocity * twt / 2000 : null;
}
