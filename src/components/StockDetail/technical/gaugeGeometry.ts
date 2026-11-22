/** Gauge geometry (SVG viewBox 0 0 280 145). */
export const GAUGE_CX = 140;
export const GAUGE_CY = 116;
export const GAUGE_R = 84;
const NEEDLE_LENGTH = 70;

/** Needle angle in degrees: score 0 -> 180 (left), 100 -> 0 (right); clamped to 0-100. */
export const needleDegrees = (score: number) => 180 - (Math.min(100, Math.max(0, score)) / 100) * 180;

/** Diamond-tapered chronograph pointer path for a 0-100 score. */
export function needlePath(score: number): string {
  const cx = GAUGE_CX;
  const cy = GAUGE_CY;
  const rad = (needleDegrees(score) * Math.PI) / 180;
  const perpRad = rad + Math.PI / 2;

  const tipX = cx + NEEDLE_LENGTH * Math.cos(rad);
  const tipY = cy - NEEDLE_LENGTH * Math.sin(rad);
  const tailX = cx - 14 * Math.cos(rad);
  const tailY = cy + 14 * Math.sin(rad);
  const baseL_X = cx + 5 * Math.cos(perpRad);
  const baseL_Y = cy - 5 * Math.sin(perpRad);
  const baseR_X = cx - 5 * Math.cos(perpRad);
  const baseR_Y = cy + 5 * Math.sin(perpRad);

  return `M ${tailX} ${tailY} L ${baseL_X} ${baseL_Y} L ${tipX} ${tipY} L ${baseR_X} ${baseR_Y} Z`;
}

/** Divider line between two zones, at a band score (20 / 40 / 60 / 80). */
export function zoneDivider(bandScore: number) {
  const deg = 180 - bandScore * 1.8;
  const slitRad = (deg * Math.PI) / 180;
  return {
    x1: GAUGE_CX + (GAUGE_R - 9) * Math.cos(slitRad),
    y1: GAUGE_CY - (GAUGE_R - 9) * Math.sin(slitRad),
    x2: GAUGE_CX + (GAUGE_R + 9) * Math.cos(slitRad),
    y2: GAUGE_CY - (GAUGE_R + 9) * Math.sin(slitRad),
  };
}
