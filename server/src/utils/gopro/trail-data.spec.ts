import { describe, expect, it } from 'vitest';
import { getTrailData, readTrailSnapshot } from 'src/utils/gopro/trail-data.js';
import { TrailTrack, matchTrails } from 'src/utils/gopro/trails.js';

describe('trail snapshot', () => {
  it('should ship the Whistler trails of 2025-09-01', () => {
    const snapshot = readTrailSnapshot();

    expect(snapshot.date).toBe('2025-09-01T00:00:00Z');
    expect(snapshot.source).toContain('OpenStreetMap');
    expect(snapshot.bbox).toEqual([50.055, -123.09, 50.135, -122.93]);
    expect(snapshot.ways).toHaveLength(1818);
    expect(snapshot.ways.filter(({ kind }) => kind === 'lift')).toHaveLength(16);
    expect(new Set(snapshot.ways.map(({ id }) => id)).size).toBe(1818);
    expect(snapshot.ways.every(({ points }) => points.length >= 2)).toBe(true);
  });

  it('should include the hand fixes of the build script', () => {
    const { ways } = readTrailSnapshot();

    // added from later OpenStreetMap data
    expect(ways.find(({ id }) => id === 1_575_893_905)).toMatchObject({ name: 'Filthy Ape', difficulty: 'pro' });
    // the lower part of Original Sin, unnamed in OpenStreetMap
    expect(ways.find(({ id }) => id === 941_576_440)).toMatchObject({ name: 'Original Sin', difficulty: 'black' });
  });

  it('should read the snapshot once', () => {
    const data = getTrailData();

    expect(data.network.size).toBe(1818);
    expect(getTrailData()).toBe(data);
  });

  it('should recognise a ride down a real trail', () => {
    const { snapshot, network } = getTrailData();
    const way = snapshot.ways
      .filter(({ name }) => name === 'Blue Velvet')
      .toSorted((a, b) => b.points.length - a.points.length)[0];
    // one point per second along the way, at 5 m/s as far as the matcher is told
    const track: TrailTrack = { t: [], latitude: [], longitude: [], speed: [], distance: [] };
    for (const [index, [latitude, longitude]] of way.points.entries()) {
      track.t.push(index);
      track.latitude.push(latitude);
      track.longitude.push(longitude);
      track.speed.push(5);
      track.distance.push(index * 5);
    }

    const segments = matchTrails(network, track)!;

    expect(segments.map(({ name }) => name)).toEqual(['Blue Velvet']);
    expect(segments[0]).toMatchObject({ kind: 'trail', difficulty: 'blue', confidence: 'high' });
  });
});
