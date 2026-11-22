import { describe, it, expect } from 'vitest';
import { GAUGE_CX, GAUGE_CY, needleDegrees, needlePath, zoneDivider } from './gaugeGeometry';
import { fmtNum } from './format';

/** Tip of the needle = third point of the path. */
const tipOf = (path: string) => {
  const nums = path.match(/-?\d+(\.\d+)?(e-?\d+)?/g)!.map(Number);
  return { x: nums[4], y: nums[5] };
};

describe('needleDegrees', () => {
  it('maps 0 -> 180, 50 -> 90, 100 -> 0 and clamps out-of-range scores', () => {
    expect(needleDegrees(0)).toBe(180);
    expect(needleDegrees(50)).toBe(90);
    expect(needleDegrees(100)).toBe(0);
    expect(needleDegrees(-10)).toBe(180);
    expect(needleDegrees(150)).toBe(0);
  });
});

describe('needlePath', () => {
  it('points left at 0, up at 50 and right at 100', () => {
    const left = tipOf(needlePath(0));
    expect(left.x).toBeCloseTo(GAUGE_CX - 70);
    expect(left.y).toBeCloseTo(GAUGE_CY);

    const up = tipOf(needlePath(50));
    expect(up.x).toBeCloseTo(GAUGE_CX);
    expect(up.y).toBeCloseTo(GAUGE_CY - 70);

    const right = tipOf(needlePath(100));
    expect(right.x).toBeCloseTo(GAUGE_CX + 70);
    expect(right.y).toBeCloseTo(GAUGE_CY);
  });

  it('is a closed 4-point path', () => {
    expect(needlePath(42)).toMatch(/^M [^LZ]+ L [^LZ]+ L [^LZ]+ L [^LZ]+ Z$/);
  });
});

describe('zoneDivider', () => {
  it('draws the 50 divider vertically across the arc', () => {
    const d = zoneDivider(50);
    expect(d.x1).toBeCloseTo(GAUGE_CX);
    expect(d.x2).toBeCloseTo(GAUGE_CX);
    expect(d.y1).toBeCloseTo(GAUGE_CY - 75);
    expect(d.y2).toBeCloseTo(GAUGE_CY - 93);
  });
});

describe('fmtNum', () => {
  it('formats finite numbers and dashes the rest', () => {
    expect(fmtNum(1.234)).toBe('1.23');
    expect(fmtNum(1.5, 0)).toBe('2');
    expect(fmtNum(null)).toBe('-');
    expect(fmtNum(undefined)).toBe('-');
    expect(fmtNum(Number.NaN)).toBe('-');
  });
});
