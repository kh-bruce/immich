import { describe, expect, it } from 'vitest';
import { TrailNetwork, TrailTrack, TrailWay, matchTrails } from 'src/utils/gopro/trails.js';

// Positions in these tests are metres east and north of this point.
const ORIGIN = { latitude: 50.1, longitude: -123 };
const METRES_PER_DEGREE_LATITUDE = 110_540;
const METRES_PER_DEGREE_LONGITUDE = Math.cos((ORIGIN.latitude * Math.PI) / 180) * 111_320;

type Xy = [number, number];

const toLatLon = ([x, y]: Xy): [number, number] => [
  ORIGIN.latitude + y / METRES_PER_DEGREE_LATITUDE,
  ORIGIN.longitude + x / METRES_PER_DEGREE_LONGITUDE,
];

const makeWay = (id: number, corners: Xy[], way: Partial<TrailWay> = {}): TrailWay => ({
  id,
  kind: 'trail',
  type: 'path',
  name: `Trail ${id}`,
  difficulty: 'blue',
  oneway: 0,
  bike: true,
  points: corners.map((corner) => toLatLon(corner)),
  ...way,
});

const makeNetwork = (...ways: TrailWay[]) => new TrailNetwork(ways, ORIGIN);

/**
A track through the corners at a steady speed, three points per real second.
`timeScale` above 1 makes it a time-lapse: the same ride in less video time.
*/
const ride = (corners: Xy[], speed = 6, timeScale = 1): TrailTrack => {
  const track: TrailTrack = { t: [], latitude: [], longitude: [], speed: [], distance: [] };
  const lengths = corners.slice(1).map(([x, y], index) => Math.hypot(x - corners[index][0], y - corners[index][1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  for (let step = 0; (step * speed) / 3 <= total; step++) {
    let left = (step * speed) / 3;
    let leg = 0;
    while (leg < lengths.length - 1 && left > lengths[leg]) {
      left -= lengths[leg];
      leg++;
    }
    const part = left / lengths[leg];
    const [latitude, longitude] = toLatLon([
      corners[leg][0] + (corners[leg + 1][0] - corners[leg][0]) * part,
      corners[leg][1] + (corners[leg + 1][1] - corners[leg][1]) * part,
    ]);
    track.t.push(step / 3 / timeScale);
    track.latitude.push(latitude);
    track.longitude.push(longitude);
    track.speed.push(speed);
    track.distance.push((step * speed) / 3);
  }
  return track;
};

const names = (segments: ReturnType<typeof matchTrails>) => segments?.map(({ kind, name }) => name ?? kind);

describe('matchTrails', () => {
  it('should find the trail a track follows', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 300],
        [0, 600],
      ]),
    );
    const track = ride([
      [3, 50],
      [3, 350],
    ]);

    expect(matchTrails(network, track)).toEqual([
      {
        start: 0,
        end: 50,
        kind: 'trail',
        name: 'Trail 1',
        difficulty: 'blue',
        distance: 300,
        maxSpeed: 6,
        confidence: 'high',
        alternatives: [],
      },
    ]);
  });

  it('should change trail at a junction, without a gap in time or distance', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 300],
      ]),
      makeWay(2, [
        [0, 300],
        [300, 300],
      ]),
    );
    const track = ride([
      [0, 50],
      [0, 300],
      [250, 300],
    ]);

    const segments = matchTrails(network, track)!;

    expect(names(segments)).toEqual(['Trail 1', 'Trail 2']);
    // the corner is 250 m into the ride, at 41.7 s
    expect(segments[0].end).toBeGreaterThan(40);
    expect(segments[0].end).toBeLessThan(43.5);
    expect(segments[1].start).toBe(segments[0].end);
    expect(segments[1].end).toBeCloseTo(track.t.at(-1)!, 2);
    expect(segments[0].distance + segments[1].distance).toBeCloseTo(track.distance.at(-1)!, 1);
  });

  it('should mark the time away from every way', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 200],
      ]),
      makeWay(2, [
        [0, 400],
        [0, 600],
      ]),
    );
    const track = ride([
      [0, 50],
      [0, 550],
    ]);

    const segments = matchTrails(network, track)!;

    expect(names(segments)).toEqual(['Trail 1', 'off', 'Trail 2']);
    expect(segments[1]).toMatchObject({ kind: 'off', name: null, difficulty: null, confidence: null });
    // ways are looked for within 35 m, so the track leaves the first one around 235 m north
    expect(segments[1].start).toBeGreaterThan(25);
    expect(segments[1].end).toBeLessThan(60);
  });

  it('should join a few seconds on another trail to the trail before it', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 195],
        [0, 235],
        [0, 600],
      ]),
      makeWay(2, [
        [0, 195],
        [12, 200],
        [12, 230],
        [0, 235],
      ]),
    );
    // leaves trail 1 for under 5 seconds: 56 m at 12 m/s
    const track = ride(
      [
        [0, 50],
        [0, 195],
        [12, 200],
        [12, 230],
        [0, 235],
        [0, 400],
      ],
      12,
    );

    const segments = matchTrails(network, track)!;

    expect(names(segments)).toEqual(['Trail 1']);
    expect(segments[0].alternatives).toEqual(['Trail 2']);
    expect(segments[0].confidence).toBe('high');
  });

  it('should join a few seconds at the start to the trail after it', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 20],
      ]),
      makeWay(2, [
        [0, 20],
        [0, 400],
      ]),
    );
    const track = ride([
      [0, 2],
      [0, 300],
    ]);

    const segments = matchTrails(network, track)!;

    expect(names(segments)).toEqual(['Trail 2']);
    expect(segments[0].start).toBe(0);
    expect(segments[0].alternatives).toEqual(['Trail 1']);
    expect(segments[0].distance).toBeCloseTo(track.distance.at(-1)!, 1);
  });

  it('should treat ways with the same name as one trail and take its usual difficulty', () => {
    const network = makeNetwork(
      makeWay(
        1,
        [
          [0, 0],
          [0, 40],
        ],
        { name: 'Long One', difficulty: 'green' },
      ),
      makeWay(
        2,
        [
          [0, 40],
          [0, 400],
        ],
        { name: 'Long One', difficulty: 'black' },
      ),
    );
    const track = ride([
      [0, 10],
      [0, 300],
    ]);

    const segments = matchTrails(network, track)!;

    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ name: 'Long One', difficulty: 'black' });
  });

  it('should keep a way without a name as a trail with no name', () => {
    const network = makeNetwork(
      makeWay(
        1,
        [
          [0, 0],
          [0, 150],
        ],
        { name: null, difficulty: null },
      ),
      makeWay(
        2,
        [
          [0, 150],
          [0, 400],
        ],
        { name: null, difficulty: null },
      ),
    );
    const track = ride([
      [0, 10],
      [0, 300],
    ]);

    const segments = matchTrails(network, track)!;

    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ kind: 'trail', name: null, difficulty: null, confidence: 'high' });
  });

  it('should rate the confidence by how far the track is from the trail', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 600],
      ]),
    );
    const confidenceAt = (east: number) =>
      matchTrails(
        network,
        ride([
          [east, 50],
          [east, 350],
        ]),
      )![0].confidence;

    expect(confidenceAt(5)).toBe('high');
    expect(confidenceAt(12)).toBe('medium');
    expect(confidenceAt(25)).toBe('low');
  });

  it('should prefer the trail that may be ridden in this direction', () => {
    const network = makeNetwork(
      // drawn from south to north, and one-way
      makeWay(
        1,
        [
          [0, 0],
          [0, 600],
        ],
        { oneway: 1 },
      ),
      makeWay(2, [
        [10, 0],
        [10, 600],
      ]),
    );

    // 3 m from the one-way trail and 7 m from the other one
    const north = ride([
      [3, 50],
      [3, 350],
    ]);
    const south = ride([
      [3, 350],
      [3, 50],
    ]);

    expect(names(matchTrails(network, north))).toEqual(['Trail 1']);
    expect(names(matchTrails(network, south))).toEqual(['Trail 2']);
  });

  it('should respect a one-way trail drawn against its direction', () => {
    const network = makeNetwork(
      makeWay(
        1,
        [
          [0, 0],
          [0, 600],
        ],
        { oneway: -1 },
      ),
      makeWay(2, [
        [10, 0],
        [10, 600],
      ]),
    );
    const north = ride([
      [3, 50],
      [3, 350],
    ]);

    expect(names(matchTrails(network, north))).toEqual(['Trail 2']);
  });

  it('should prefer a bike trail to a path that is not for bikes', () => {
    const network = makeNetwork(
      makeWay(
        1,
        [
          [0, 0],
          [0, 600],
        ],
        { bike: false },
      ),
      makeWay(2, [
        [8, 0],
        [8, 600],
      ]),
    );
    // a little closer to the hiking path
    const track = ride([
      [3.5, 50],
      [3.5, 350],
    ]);

    expect(names(matchTrails(network, track))).toEqual(['Trail 2']);
  });

  it('should keep a bike trail but lower its confidence when a road is clearly closer', () => {
    const road = (name: string | null) =>
      makeWay(
        1,
        [
          [0, 0],
          [0, 600],
        ],
        { bike: false, type: 'track', name },
      );
    const trail = makeWay(2, [
      [9, 0],
      [9, 600],
    ]);
    // 1 m from the road and 8 m from the bike trail
    const track = ride([
      [1, 50],
      [1, 350],
    ]);

    const named = matchTrails(makeNetwork(road('Bear Cub Road'), trail), track)!;
    const unnamed = matchTrails(makeNetwork(road(null), trail), track)!;

    expect(names(named)).toEqual(['Trail 2']);
    expect(named[0]).toMatchObject({ confidence: 'low', alternatives: ['Bear Cub Road'] });
    expect(unnamed[0]).toMatchObject({ name: 'Trail 2', confidence: 'low', alternatives: [] });
  });

  it('should keep the confidence of a trail when the other way is only a little closer', () => {
    const network = makeNetwork(
      makeWay(
        1,
        [
          [0, 0],
          [0, 600],
        ],
        { bike: false },
      ),
      makeWay(2, [
        [6, 0],
        [6, 600],
      ]),
    );
    // 1 m from the path and 5 m from the bike trail: 4 m closer is within GPS error
    const track = ride([
      [1, 50],
      [1, 350],
    ]);

    expect(matchTrails(network, track)![0]).toMatchObject({ name: 'Trail 2', confidence: 'high', alternatives: [] });
  });

  describe('lifts', () => {
    const network = makeNetwork(
      // drawn from the bottom station to the top
      makeWay(
        1,
        [
          [0, 0],
          [0, 600],
        ],
        { kind: 'lift', type: 'chair_lift', name: 'Some Chair', difficulty: null, bike: false },
      ),
    );
    const up: Xy[] = [
      [2, 50],
      [2, 350],
    ];

    it('should find a lift ridden upwards', () => {
      const segments = matchTrails(network, ride(up, 5))!;

      expect(segments).toHaveLength(1);
      expect(segments[0]).toMatchObject({ kind: 'lift', name: 'Some Chair', difficulty: null, confidence: 'high' });
    });

    it('should not take a ride down under the lift for the lift', () => {
      expect(names(matchTrails(network, ride(up.toReversed(), 5)))).toEqual(['off']);
    });

    it('should not take walking along the lift line for the lift', () => {
      expect(names(matchTrails(network, ride(up, 1)))).toEqual(['off']);
    });
  });

  it('should count the seconds of a time-lapse in real time', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 300],
      ]),
      makeWay(2, [
        [0, 300],
        [300, 300],
      ]),
    );
    // a 92-second ride in 1.5 seconds of video
    const track = ride(
      [
        [0, 50],
        [0, 300],
        [250, 300],
      ],
      6,
      60,
    );

    expect(names(matchTrails(network, track, 60))).toEqual(['Trail 1', 'Trail 2']);
    // taken for a normal video, each trail would be too short to stand on its own
    expect(names(matchTrails(network, track))).toEqual(['Trail 1']);
  });

  it('should have no result away from the network', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 600],
      ]),
    );
    const far = ride([
      [500, 50],
      [500, 350],
    ]);

    expect(matchTrails(network, far)).toBeNull();
    expect(matchTrails(makeNetwork(), far)).toBeNull();
  });

  it('should have no result for a track of two points', () => {
    const network = makeNetwork(
      makeWay(1, [
        [0, 0],
        [0, 600],
      ]),
    );
    const track = ride([
      [0, 50],
      [0, 53],
    ]);

    expect(track.t).toHaveLength(2);
    expect(matchTrails(network, track)).toBeNull();
  });
});

describe('TrailNetwork', () => {
  const network = makeNetwork(
    makeWay(1, [
      [0, 0],
      [0, 300],
    ]),
    makeWay(2, [
      [0, 300],
      [300, 300],
    ]),
    makeWay(3, [
      [1000, 1000],
      [1300, 1000],
    ]),
  );

  it('should turn positions into metres from its origin', () => {
    const [x, y] = network.project(...toLatLon([120, -45]));

    expect(x).toBeCloseTo(120, 6);
    expect(y).toBeCloseTo(-45, 6);
  });

  it('should find the ways around a position', () => {
    expect(network.near([5, 150])).toEqual([1]);
    expect(network.near([5, 295])).toEqual([1, 2]);
    expect(network.near([1150, 1010])).toEqual([3]);
    expect(network.near([600, 600])).toEqual([]);
  });

  it('should find the ways in a box', () => {
    const network = makeNetwork(
      makeWay(3, [
        [0, 0],
        [100, 0],
      ]),
      // crosses the box without a point in it
      makeWay(1, [
        [50, -500],
        [50, 500],
      ]),
      makeWay(2, [
        [1000, 1000],
        [1100, 1000],
      ]),
    );
    const [south, west] = toLatLon([-50, -50]);
    const [north, east] = toLatLon([150, 50]);

    expect(network.within([south, west, north, east]).map(({ id }) => id)).toEqual([1, 3]);
    expect(network.within([south, west, north, east])[1]).toMatchObject({ name: 'Trail 3', points: expect.any(Array) });
  });

  it('should know which ways share a point', () => {
    expect(network.touches(1, 2)).toBe(true);
    expect(network.touches(2, 1)).toBe(true);
    expect(network.touches(1, 3)).toBe(false);
  });

  it('should centre itself on its ways when no origin is given', () => {
    const centred = new TrailNetwork([
      makeWay(1, [
        [-100, -100],
        [100, 100],
      ]),
    ]);
    const [x, y] = centred.project(ORIGIN.latitude, ORIGIN.longitude);

    expect(centred.size).toBe(1);
    expect(x).toBeCloseTo(0, 3);
    expect(y).toBeCloseTo(0, 3);
  });
});
