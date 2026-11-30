// Sampling rules for the AgriSense app.
//
// A "sampling hole" is a place where soil is physically collected for the composite soil sample.
// It is NOT a sensor reading: the sensor readings are always taken later, from the prepared sample.
//
// The plot-area brackets, the number of holes for each bracket, the placement patterns and the
// 40 m² limit below are AgriSense operating rules, not a measured sensor property. The spacing
// is approximate placement guidance between sampling holes only.

export const MAX_ZONE_AREA = 40; // m², largest single assessment zone

// Each tier: the plot area it covers (up to and including `max`), the number of sampling holes,
// the sampling type and the placement pattern.
const TIERS = [
  { max: 5, holes: 1, type: 'Single-point assessment', pattern: 'Center' },
  { max: 12, holes: 2, type: 'Multi-point assessment', pattern: 'Diagonal' },
  { max: 18, holes: 3, type: 'Multi-point assessment', pattern: 'Zigzag' },
  { max: 25, holes: 4, type: 'Multi-point assessment', pattern: 'Zigzag' },
  { max: 33, holes: 5, type: 'Multi-point assessment', pattern: 'Zigzag' },
  { max: 40, holes: 6, type: 'Multi-point assessment', pattern: 'Zigzag' },
];

// Marker positions for the diagram: x = % from the left, y = % from the top of the plot
// rectangle. The order of the list is the order in which the holes are dug.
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
  const { holes, type, pattern } = tier;
  // Approximate spacing d = sqrt(A / n) between sampling holes, shown to one decimal place (only for 2+ holes).
  const spacing = holes > 1 ? Number(Math.sqrt(area / holes).toFixed(1)) : null;
  return {
    area,
    holes,
    type,
    pattern,
    spacing,
    spacingText: spacing === null ? 'Single sampling hole (no spacing)' : `About ${spacing} m`,
    markers: markerLayout(holes),
  };
}

// ---- Soil preparation guide wording ----
// The depth below is the depth used when collecting soil for the composite sample.
// It is not an insertion depth for the electronic probe.
const DEPTH_STEP =
  'Dig a V-shaped hole approximately 8–12 inches deep (about 20–30 cm). This is the depth for collecting soil for the composite sample.';

export const CONSISTENCY_NOTE =
  'Follow the same soil collection, mixing, and sensor insertion procedure for every assessment to help produce consistent readings.';

// The numbered preparation steps for a plan with `holes` sampling holes (1 to 6).
// Returns an empty list for anything else.
export function preparationSteps(holes) {
  if (!Number.isInteger(holes) || holes < 1 || holes > 6) return [];

  if (holes === 1) {
    return [
      'Clear stones, grass, roots, and other debris from the soil surface at the sampling hole shown in the diagram.',
      DEPTH_STEP,
      'Set aside and do not use the soil that came out while digging.',
      'From one side of the hole, cut or scrape a slice of soil approximately one inch thick.',
      'Divide the slice into three vertical portions. Discard both outer portions and keep the middle portion, approximately one inch wide.',
      'Repeat on the opposite side of the same hole. Keep at least two middle slices from opposite sides of the hole.',
      'Place the retained slices in a clean cup or bucket and mix them thoroughly.',
      'If the amount of soil is not enough for proper probe contact, collect another prepared slice from the same hole using the same procedure, and mix it in.',
      'Place the prepared soil in a cup or bucket suitable for sensor insertion.',
    ];
  }

  const others = holes - 1;
  return [
    `Distribute the ${holes} sampling holes across the plot by following the numbered diagram. Work through them in numbered order.`,
    'At every sampling hole, clear stones, grass, roots, and other debris from the soil surface.',
    DEPTH_STEP,
    'Set aside and do not use the soil that came out while digging each hole.',
    'From one side of the hole, cut or scrape a slice of soil approximately one inch thick.',
    'Divide the slice into three vertical portions. Discard both outer portions and keep the middle portion, approximately one inch wide.',
    'Place the retained middle portion in a clean cup or bucket.',
    `Repeat this procedure at ${others === 1 ? 'the other numbered sampling hole' : `each of the other ${others} numbered sampling holes`}, adding each retained middle portion to the same cup or bucket.`,
    'Combine all the retained soil in the cup or bucket and mix it thoroughly.',
    'If the amount of soil is not enough for proper probe contact, collect another prepared slice using the same procedure, and mix it in.',
    'If the combined soil weighs more than approximately one kilogram, divide it into four portions, keep two opposite quarters, and mix them together. Repeat until approximately one kilogram remains.',
    'Place the prepared composite soil in a cup or bucket suitable for sensor insertion.',
  ];
}