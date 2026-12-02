import {
  formatClock,
  formatDescent,
  formatDistance,
  getEventCounts,
  getTrackSummary,
  toKmh,
} from '#lib/utils/gopro.ts';
import { goproData } from '#test/unit/gopro-data.ts';

describe('gopro utils', () => {
  it('formats distances in metres, then kilometres', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(620.4)).toBe('620 m');
    expect(formatDistance(999.4)).toBe('999 m');
    expect(formatDistance(1234)).toBe('1.2 km');
  });

  it('shows a descent as a negative number', () => {
    expect(formatDescent(91.4)).toBe('−91 m');
    expect(formatDescent(0.2)).toBe('0 m');
  });

  it('converts m/s to km/h', () => {
    expect(toKmh(12.97)).toBeCloseTo(46.7, 1);
  });

  it('formats video time', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(102.2)).toBe('1:42');
    expect(formatClock(-1)).toBe('0:00');
    expect(formatClock(3725)).toBe('1:02:05');
  });

  it('summarises the track, or nothing without GPS', () => {
    expect(getTrackSummary(goproData())).toBe('600 m · −91 m');
    expect(getTrackSummary(goproData({ gps: null, track: null }))).toBeUndefined();
  });

  it('counts the events', () => {
    expect(getEventCounts(goproData())).toEqual({ airtime: 5, impacts: 4, loud: 5 });
  });
});
