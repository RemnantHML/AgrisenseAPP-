// Sampling rules for the AgriSense prototype.
//
// IMPORTANT: the plot-area brackets, placement patterns and the 40 m² limit below are
// AgriSense prototype operating rules. They are NOT a measured sensor property: one probe
// reading does not "cover" a fixed number of square meters. The spacing is approximate
// placement guidance only, not a sensing radius or a scientifically validated distance.

export const MAX_ZONE_AREA = 40; // m², largest single assessment zone

// Each tier: the plot area it covers (up to and including `max`), the number of readings,
// the sampling type and the placement pattern.
const TIERS = [
  { max: 5, readings: 1, type: 'Single-point assessment', pattern: 'Center' },
  { max: 12, readings: 2, type: 'Multi-point assessment', pattern: 'Diagonal' },
  { max: 18, readings: 3, type: 'Multi-point assessment', pattern: 'Zigzag' },
  { max: 25, readings: 4, type: 'Multi-point assessment', pattern: 'Zigzag' },
  { max: 33, readings: 5, type: 'Multi-point assessment', pattern: 'Zigzag' },
  { max: 40, readings: 6, type: 'Multi-point assessment', pattern: 'Zigzag' },
];

// Marker positions for the diagram: x = % from the left, y = % from the top of the plot
// rectangle. The order of the list is the order in which readings are collected.
// These are approximate guides, not GPS coordinates.
const LAYOUTS = {
  1: [[50, 50]],
  2: [[25, 25], [75, 75]],
  3: [[20, 25], [50, 50], [80, 75]],
  4: [[20, 25], [40, 75], [60, 25], [80, 75]],
  5: [[16, 25], [33, 75], [50, 50], [67, 25], [84, 75]],
  6: [[12, 25], [28, 75], [44, 25], [60, 75], [76, 25], [92, 75]],
};

export const markerLayout = count => (LAYOUTS[count] || []).map(([x, y]) => ({ x, y }));

// Reads what the user typed. Accepts digits with an optional decimal part ("12", "12.5",
// "12,5", ".5"). Rejects blanks, letters, "1.2.3", "0x10", "1e3", signs, zero and negatives.
// Returns { ok: true, value } or { ok: false, error }. Values above 40 are valid numbers here;
// samplingPlan() is what decides whether a plan can be made.
export function parsePlotArea(text) {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return { ok: false, error: 'Enter the estimated plot area in square meters (m²).' };
  if (!/^(\d+([.,]\d+)?|[.,]\d+)$/.test(raw)) {
    return { ok: false, error: 'Enter a number only, for example 12 or 12.5.' };
  }
  const value = Number(raw.replace(',', '.'));
  if (!Number.isFinite(value)) return { ok: false, error: 'Enter a smaller number.' };
  if (value <= 0) return { ok: false, error: 'The plot area must be greater than 0 m².' };
  return { ok: true, value };
}

// Plain-text version of an area for display: no trailing zeros, at most 4 decimals.
export const formatArea = value =>
  typeof value === 'number' && Number.isFinite(value) ? String(Number(value.toFixed(4))) : '—';

// The sampling plan for an estimated plot area (m²), or null when the area is not a number
// greater than 0 and at most 40 m².
export function samplingPlan(area) {
  if (typeof area !== 'number' || !Number.isFinite(area) || area <= 0 || area > MAX_ZONE_AREA) return null;
  const tier = TIERS.find(item => area <= item.max);
  const { readings, type, pattern } = tier;
  // Approximate spacing d = sqrt(A / n), shown to one decimal place (only for 2+ readings).
  const spacing = readings > 1 ? Number(Math.sqrt(area / readings).toFixed(1)) : null;
  return {
    area,
    readings,
    type,
    pattern,
    spacing,
    spacingText: spacing === null ? 'Single stabilized reading' : `About ${spacing} m`,
    markers: markerLayout(readings),
  };
}