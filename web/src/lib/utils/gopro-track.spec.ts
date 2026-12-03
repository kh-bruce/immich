import {
  getElevationPaths,
  getLabelAlign,
  getPlayedLine,
  getTrackBounds,
  getTrackFraction,
  getTrackLine,
  getTrackPoint,
} from '#lib/utils/gopro-track.ts';
import { goproData } from '#test/unit/gopro-data.ts';
import type { GoproTrackDto } from '@immich/sdk';

const track = goproData().track as GoproTrackDto;
const line = getTrackLine(track);

describe('gopro track utils', () => {
  it('turns the track into [longitude, latitude] points and their bounds', () => {
    expect(line).toEqual([
      [-122.95, 50.1],
      [-122.9501, 50.1001],
      [-122.9502, 50.1002],
    ]);
    expect(getTrackBounds(track)).toEqual([
      [-122.9502, 50.1],
      [-122.95, 50.1002],
    ]);
  });

  it('finds the position, speed and altitude at a moment of the video', () => {
    const point = getTrackPoint(track, 0.5);
    expect(point?.lngLat[0]).toBeCloseTo(-122.95005, 6);
    expect(point?.lngLat[1]).toBeCloseTo(50.10005, 6);
    expect(point?.speed).toBeCloseTo(3.24);
    expect(point?.altitude).toBe(761.5);

    expect(getTrackPoint(track, -3)?.lngLat).toEqual(line[0]);
    expect(getTrackPoint(track, 99)?.lngLat).toEqual(line[2]);
    expect(getTrackPoint({ ...track, t: [], latitude: [], longitude: [] }, 1)).toBeUndefined();
  });

  it('cuts the line at the playback position', () => {
    expect(getPlayedLine(line, track, 0)).toEqual([]);
    expect(getPlayedLine(line, track, 1)).toEqual(line.slice(0, 2));

    const played = getPlayedLine(line, track, 1.5);
    expect(played).toHaveLength(3);
    expect(played.slice(0, 2)).toEqual(line.slice(0, 2));
    expect(played[2][0]).toBeCloseTo(-122.95015, 6);

    expect(getPlayedLine(line, track, 99)).toEqual(line);
  });

  it('gives the playback position as a fraction of the track', () => {
    expect(getTrackFraction(track, -1)).toBe(0);
    expect(getTrackFraction(track, 1)).toBe(0.5);
    expect(getTrackFraction(track, 99)).toBe(1);
  });

  it('draws the elevation profile from the highest to the lowest point', () => {
    expect(getElevationPaths(track, 100, 10)).toEqual({
      line: 'M0,0L50,5L100,10',
      area: 'M0,0L50,5L100,10L100,10L0,10Z',
    });
    expect(getElevationPaths(track, 100, 30, 10)?.line).toBe('M0,10L50,15L100,20');
    expect(getElevationPaths({ ...track, altitude: [700, 700, 700] }, 100, 10)?.line).toBe('M0,5L50,5L100,5');
    expect(getElevationPaths({ ...track, t: [0], altitude: [700] }, 100, 10)).toBeUndefined();
  });

  it('lets the position label grow away from the nearer side of the track', () => {
    const bounds = getTrackBounds(track);
    expect(getLabelAlign(bounds, [-122.9502, 50.1])).toBe('start');
    expect(getLabelAlign(bounds, [-122.9501, 50.1])).toBe('center');
    expect(getLabelAlign(bounds, [-122.95, 50.1])).toBe('end');
    // a track that goes straight north or south
    expect(
      getLabelAlign(
        [
          [-122.95, 50.1],
          [-122.95, 50.2],
        ],
        [-122.95, 50.15],
      ),
    ).toBe('center');
  });
});
