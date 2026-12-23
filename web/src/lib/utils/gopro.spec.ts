import {
  formatClock,
  formatDescent,
  formatDistance,
  formatFps,
  formatMuid,
  formatUtc,
  getEventCounts,
  getResolutionName,
  getSpeedAt,
  getTrackSummary,
  toKmh,
  valueAt,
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
    expect(getEventCounts(goproData())).toEqual({ airtime: 5, impacts: 4, loud: 5, crashes: 0 });
  });

  it('interpolates a series and holds its ends', () => {
    const times = [0, 1, 2, 4];
    const values = [10, 20, 40, 0];
    expect(valueAt(times, values, -1)).toBe(10);
    expect(valueAt(times, values, 0.5)).toBe(15);
    expect(valueAt(times, values, 3)).toBe(20);
    expect(valueAt(times, values, 9)).toBe(0);
    expect(valueAt([], [], 1)).toBeUndefined();
  });

  it('reads the speed in km/h at a moment, or nothing without a track', () => {
    expect(getSpeedAt(goproData(), 0.5)).toBeCloseTo(3.24, 2);
    expect(getSpeedAt(goproData({ track: null }), 0.5)).toBeUndefined();
  });

  it('formats the whole recording ID, as 8 little-endian numbers (GX012161)', () => {
    expect(formatMuid('00112233445566778899aabbccddeeff0102030405060708090a000000000000')).toBe(
      '33221100-77665544-BBAA9988-FFEEDDCC-04030201-08070605-00000A09-00000000',
    );
    // The next file of the same camera: the first 4 numbers stay, the rest differ.
    expect(formatMuid('00112233445566778899aabbccddeeff1112131415161718191a000000000000')).toBe(
      '33221100-77665544-BBAA9988-FFEEDDCC-14131211-18171615-00001A19-00000000',
    );
  });

  it('formats the frame rate with at most 2 decimals', () => {
    expect(formatFps(59.9401)).toBe('59.94fps');
    expect(formatFps(23.976)).toBe('23.98fps');
    expect(formatFps(24)).toBe('24fps');
    expect(formatFps(119.88)).toBe('119.88fps');
  });

  it('names GoPro video sizes', () => {
    expect(getResolutionName(2704, 2028)).toBe('2.7K 4:3');
    expect(getResolutionName(2028, 2704)).toBe('2.7K 4:3');
    expect(getResolutionName(3840, 2160)).toBe('4K 16:9');
    expect(getResolutionName(5312, 2988)).toBe('5.3K 16:9');
    expect(getResolutionName(1920, 1440)).toBe('1440p 4:3');
    expect(getResolutionName(1920, 1080)).toBe('1080p 16:9');
    expect(getResolutionName(1000, 999)).toBe('999p');
  });

  it('formats GPS time in UTC to a tenth of a second', () => {
    expect(formatUtc(1_752_546_228_231)).toBe('2025-07-15 02:23:48.2');
  });
});
