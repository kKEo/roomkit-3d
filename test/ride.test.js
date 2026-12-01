import { describe, it, expect } from 'vitest';
import { stepRide, RIDE } from '../src/lib/ride.js';
import { segwayShape, riderGeometry, chassisGeometry, wheelsGeometry } from '../src/scene/segway.js';

const DT = 1 / 60;
/** Runs a figure for `seconds`, its visitor at `at(t)` → `[x, y, z]` and heading `yaw`. */
function run(ride, seconds, at, yaw = 0, opts) {
  for (let t = DT; t <= seconds + 1e-9; t += DT) ride = stepRide(ride, at(t), yaw, DT, opts);
  return ride;
}

describe('stepRide', () => {
  it('puts a visitor seen for the first time on the spot, upright', () => {
    const r = stepRide(null, [3, 1.6, -2], 1, DT);
    expect(r.p).toEqual([3, 1.6, -2]);
    expect(r.yaw).toBe(1);
    expect(r.lean).toBe(0);
  });

  it('glides to a new position instead of jumping there', () => {
    let r = stepRide(null, [0, 1.6, 0], 0, DT);
    r = stepRide(r, [0, 1.6, 2], 0, DT);
    expect(r.p[2]).toBeGreaterThan(0);
    expect(r.p[2]).toBeLessThan(0.2);
    const mid = run(r, 0.1, () => [0, 1.6, 2]).p[2];
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(2);
    r = run(r, 1, () => [0, 1.6, 2]);
    expect(r.p[2]).toBeCloseTo(2, 2);
    // and it does not run past
    expect(r.p[2]).toBeLessThanOrEqual(2);
  });

  it('leans forward while it runs forward and comes upright when it stops', () => {
    let r = stepRide(null, [0, 1.6, 0], 0, DT);
    r = run(r, 1.5, t => [0, 1.6, 3 * t]);
    expect(r.lean).toBeGreaterThan(0.15);
    expect(r.lean).toBeLessThanOrEqual(RIDE.leanMax);
    r = run(r, 1.5, () => [0, 1.6, 4.5]);
    expect(Math.abs(r.lean)).toBeLessThan(0.01);
  });

  it('leans back while it runs backward', () => {
    let r = stepRide(null, [0, 1.6, 0], 0, DT);
    r = run(r, 1.5, t => [0, 1.6, -3 * t]);
    expect(r.lean).toBeLessThan(-0.15);
  });

  it('goes by the way the figure faces, not by the compass', () => {
    // facing east (+X) and moving east is forward; moving south (+Z) is a side step and leans nothing
    const east = Math.PI / 2;
    let r = run(stepRide(null, [0, 1.6, 0], east, DT), 1.5, t => [3 * t, 1.6, 0], east);
    expect(r.lean).toBeGreaterThan(0.15);
    r = run(stepRide(null, [0, 1.6, 0], east, DT), 1.5, t => [0, 1.6, 3 * t], east);
    expect(Math.abs(r.lean)).toBeLessThan(0.01);
  });

  it('never leans more than the limit, however fast', () => {
    const r = run(stepRide(null, [0, 1.6, 0], 0, DT), 2, t => [0, 1.6, 40 * t]);
    expect(r.lean).toBeLessThanOrEqual(RIDE.leanMax);
    expect(r.lean).toBeGreaterThan(RIDE.leanMax * 0.95);
  });

  it('stays upright with still wheels when told not to lean', () => {
    const r = run(stepRide(null, [0, 1.6, 0], 0, DT), 1.5, t => [0, 1.6, 3 * t], 0, { lean: false });
    expect(r.lean).toBe(0);
    expect(r.spin).toBe(0);
    expect(r.p[2]).toBeGreaterThan(3.5);
  });

  it('turns its wheels forward as it rolls forward', () => {
    let r = stepRide(null, [0, 1.6, 0], 0, DT);
    r = stepRide(r, [0, 1.6, 0.5], 0, DT);
    r = stepRide(r, [0, 1.6, 0.5], 0, DT);
    expect(r.spin).toBeGreaterThan(0);
  });

  it('turns the short way round', () => {
    let r = stepRide(null, [0, 1.6, 0], 3, DT);
    r = stepRide(r, [0, 1.6, 0], -3, DT);
    // from 3 to -3 radians is 0.28 further on, not 6 back: one frame moves it a little, never through 0
    expect(r.yaw).toBeLessThan(-3);
    expect(r.yaw).toBeGreaterThan(-3 - 0.29);
    r = run(r, 1, () => [0, 1.6, 0], -3);
    expect(r.yaw).toBeCloseTo(-3, 2);
  });

  it('keeps the peak of a jump', () => {
    // 0.6 s up and down, 0.84 m high, as a walker jumps
    let r = stepRide(null, [0, 1.6, 0], 0, DT), top = 0;
    for (let t = DT; t <= 0.8; t += DT) {
      const j = t / 0.6;
      r = stepRide(r, [0, 1.6 + (j < 1 ? 0.84 * 4 * j * (1 - j) : 0), 0], 0, DT);
      top = Math.max(top, r.p[1]);
    }
    expect(top).toBeGreaterThan(1.6 + 0.84 * 0.85);
  });

  it('holds still on a frame of no time', () => {
    const r = stepRide(null, [0, 1.6, 0], 0, DT);
    expect(stepRide(r, [5, 1.6, 0], 0, 0).p).toEqual([0, 1.6, 0]);
  });
});

describe('the segway figure', () => {
  const shape = segwayShape(1.6);
  const bounds = geo => { geo.computeBoundingBox(); return geo.boundingBox; };

  it('has wheels that reach the floor from the axle', () => {
    const b = bounds(wheelsGeometry(shape));
    expect(b.min.y).toBeCloseTo(-shape.wheelR, 2);
    expect(b.max.y).toBeCloseTo(shape.wheelR, 2);
    expect(b.max.x).toBeCloseTo(-b.min.x, 5);
  });

  it('stands the rider on the deck, below the head', () => {
    const b = bounds(riderGeometry(shape));
    expect(b.min.y).toBeCloseTo(shape.deck, 2);
    // the neck ends inside the head, whose centre is at the eyes
    expect(b.max.y).toBeGreaterThan(1.6 - shape.head);
    expect(b.max.y).toBeLessThan(1.6 + shape.head);
  });

  it('puts the bar in front of the rider, within reach, and the deck between the wheels', () => {
    const c = bounds(chassisGeometry(shape)), r = bounds(riderGeometry(shape));
    expect(c.max.z).toBeGreaterThan(0.15);
    expect(c.min.y).toBeGreaterThan(0);
    expect(c.max.y).toBeLessThan(1.2);
    // the hands end at the bar
    expect(r.max.z).toBeGreaterThan(c.max.z - 0.08);
  });

  it('carries its shading as vertex colours', () => {
    for (const geo of [riderGeometry(shape), chassisGeometry(shape), wheelsGeometry(shape)]) {
      expect(geo.attributes.color.count).toBe(geo.attributes.position.count);
    }
  });

  it('scales with the walker', () => {
    const b = bounds(riderGeometry(segwayShape(3.2)));
    expect(b.max.y).toBeGreaterThan(3.2 - 0.24);
  });
});
