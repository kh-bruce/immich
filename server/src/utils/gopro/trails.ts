import type { GoproTrack } from 'src/utils/gopro/derive.js';

// Finds which trails and lifts a GPS track follows, by map matching against a fixed set of OpenStreetMap ways.
// Only calculations; reading the snapshot file is in trail-data.ts.

// the Whistler names: Green, Blue, Black, Double Black, Pro Line
export type TrailDifficulty = 'green' | 'blue' | 'black' | 'double-black' | 'pro';

/** One OpenStreetMap way of the snapshot, as written by gopro/tools/build_trail_snapshot.py. */
export type TrailWay = {
  id: number;
  kind: 'trail' | 'lift';
  // the OpenStreetMap highway or aerialway value, e.g. "path" or "chair_lift"
  type: string;
  name: string | null;
  difficulty: TrailDifficulty | null;
  // 1: only along the direction of `points`, -1: only against it, 0: both ways
  oneway: 1 | -1 | 0;
  // tagged for bikes
  bike: boolean;
  // [latitude, longitude]
  points: [number, number][];
};

export type TrailSnapshot = {
  source: string;
  // the day the OpenStreetMap data is from
  date: string;
  // south, west, north, east
  bbox: [number, number, number, number];
  ways: TrailWay[];
};

/** A stretch of the video on one trail or lift, or away from every known way. */
export type GoproTrailSegment = {
  // seconds from the start of the video; a segment ends where the next one starts
  start: number;
  end: number;
  // `off`: not on any way of the snapshot
  kind: 'trail' | 'lift' | 'off';
  // null for a way without a name and for `off`
  name: string | null;
  difficulty: TrailDifficulty | null;
  // metres, measured like the distance of the whole track, so the segments add up to it
  distance: number;
  // m/s
  maxSpeed: number;
  // how well the GPS points fit the way; null for `off`
  confidence: 'high' | 'medium' | 'low' | null;
  // other named ways that the track touched for a few seconds within this stretch, and for a low-confidence
  // trail the way that was clearly closer to the GPS
  alternatives: string[];
};

export type TrailTrack = Pick<GoproTrack, 't' | 'latitude' | 'longitude' | 'speed' | 'distance'>;

// how far GPS points usually are from the way they are on, in metres
const GPS_SIGMA_METRES = 8;
// ways further than this from a point are not considered for it
const SEARCH_METRES = 35;
// Costs are in the unit of the GPS term, distance² / (2 σ²): being off every way costs as much as being 34 m from one.
const OFF_COST = 9;
// changing to a way that shares a point with the current one, or to and from `off`
const SWITCH_CONNECTED_COST = 1.5;
// changing to a way that does not touch the current one
const SWITCH_JUMP_COST = 10;
// riding a one-way trail against its direction
const WRONG_WAY_COST = 4;
// a way that is not tagged for bikes, such as a hiking path next to a bike trail
const NOT_BIKE_COST = 1.2;
// a lift only fits when moving along it, at more than walking pace: lift lines and stations are next to trails
const LIFT_UNLIKELY_COST = 12;
const LIFT_MIN_SPEED = 1.5;
// the direction of travel is unknown when the neighbouring points are closer together than this
const HEADING_MIN_METRES = 2;
// shorter stretches (in real seconds) are joined to a neighbour: mostly crossings and trails running side by side
const MIN_SEGMENT_SECONDS = 6;
const HIGH_CONFIDENCE = { offset: 8, share: 0.8 };
const MEDIUM_CONFIDENCE = { offset: 18, share: 0.6 };
// A named trail is only a guess (low confidence) when another way is this many metres closer to the GPS
// for this share of its points: the bike-trail preference above kept it, but the rider may have been on
// the road or path beside it.
const CLOSER_WAY = { metres: 5, share: 0.5 };

// November to April there is snow on the trails, so a track that runs along one is on skis or a snowboard
const SNOW_MONTHS = new Set([11, 12, 1, 2, 3, 4]);

const GRID_METRES = 100;
const METRES_PER_DEGREE_LATITUDE = 110_540;
const METRES_PER_DEGREE_LONGITUDE = 111_320;
// way ids are positive, so 0 can stand for "on no way"
const OFF = 0;

type Xy = [number, number];
type IndexedWay = TrailWay & { xy: Xy[] };
// south, west, north, east
type Box = [number, number, number, number];

const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

// Math.hypot is half as fast in Node, and this runs for every piece of every way near every point
// eslint-disable-next-line unicorn/prefer-modern-math-apis
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** Whether the trails can be ridden at a moment, in epoch milliseconds. */
export const isBikeSeason = (time: number) => !SNOW_MONTHS.has(new Date(time).getUTCMonth() + 1);

/** Distance from `p` to the piece of a way from `a` to `b`, and the direction of that piece. */
const distanceToPiece = (p: Xy, a: Xy, b: Xy) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const along =
    lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  const offX = p[0] - a[0] - along * dx;
  const offY = p[1] - a[1] - along * dy;
  return { distance: length(offX, offY), dx, dy };
};

const nearestPiece = (p: Xy, way: IndexedWay) => {
  let best = { distance: Infinity, dx: 0, dy: 0 };
  for (let index = 0; index < way.xy.length - 1; index++) {
    const piece = distanceToPiece(p, way.xy[index], way.xy[index + 1]);
    if (piece.distance < best.distance) {
      best = piece;
    }
  }
  return best;
};

/** The ways of a snapshot, indexed so that the ways near a position are found quickly. */
export class TrailNetwork {
  private ways = new Map<number, IndexedWay>();
  private grid = new Map<string, number[]>();
  private connected = new Map<number, Set<number>>();
  private extents: { way: TrailWay; box: Box }[] = [];
  private kx: number;
  private origin: { latitude: number; longitude: number };

  /** `origin` is where the flat map used for distances is centred; the middle of the ways when left out. */
  constructor(ways: TrailWay[], origin?: { latitude: number; longitude: number }) {
    this.origin = origin ?? TrailNetwork.middle(ways);
    this.kx = Math.cos((this.origin.latitude * Math.PI) / 180) * METRES_PER_DEGREE_LONGITUDE;

    const cells = new Map<string, Set<number>>();
    const waysAtPoint = new Map<string, Set<number>>();
    const add = (map: Map<string, Set<number>>, key: string, id: number) => {
      const ids = map.get(key);
      if (ids) {
        ids.add(id);
      } else {
        map.set(key, new Set([id]));
      }
    };

    for (const way of ways) {
      const xy = way.points.map(([latitude, longitude]) => this.project(latitude, longitude));
      this.ways.set(way.id, { ...way, xy });
      const latitudes = way.points.map(([latitude]) => latitude);
      const longitudes = way.points.map(([, longitude]) => longitude);
      this.extents.push({
        way,
        box: [Math.min(...latitudes), Math.min(...longitudes), Math.max(...latitudes), Math.max(...longitudes)],
      });
      for (let index = 0; index < xy.length - 1; index++) {
        const [x1, y1] = xy[index];
        const [x2, y2] = xy[index + 1];
        // one cell of margin, so that a way just across a cell border is still found
        for (let gx = this.cell(Math.min(x1, x2)) - 1; gx <= this.cell(Math.max(x1, x2)) + 1; gx++) {
          for (let gy = this.cell(Math.min(y1, y2)) - 1; gy <= this.cell(Math.max(y1, y2)) + 1; gy++) {
            add(cells, `${gx},${gy}`, way.id);
          }
        }
      }
      for (const [latitude, longitude] of way.points) {
        add(waysAtPoint, `${Math.round(latitude * 1e6)},${Math.round(longitude * 1e6)}`, way.id);
      }
    }

    for (const [key, ids] of cells) {
      this.grid.set(
        key,
        [...ids].toSorted((a, b) => a - b),
      );
    }
    for (const ids of waysAtPoint.values()) {
      for (const id of ids) {
        const others = this.connected.get(id);
        if (others) {
          for (const other of ids) {
            others.add(other);
          }
        } else {
          this.connected.set(id, new Set(ids));
        }
      }
    }
  }

  private static middle(ways: TrailWay[]) {
    let south = Infinity;
    let north = -Infinity;
    let west = Infinity;
    let east = -Infinity;
    for (const way of ways) {
      for (const [latitude, longitude] of way.points) {
        south = Math.min(south, latitude);
        north = Math.max(north, latitude);
        west = Math.min(west, longitude);
        east = Math.max(east, longitude);
      }
    }
    return ways.length > 0
      ? { latitude: (south + north) / 2, longitude: (west + east) / 2 }
      : { latitude: 0, longitude: 0 };
  }

  private cell(metres: number) {
    return Math.floor(metres / GRID_METRES);
  }

  get size() {
    return this.ways.size;
  }

  /** Metres east and north of the origin. Accurate enough over the few kilometres of one area. */
  project(latitude: number, longitude: number): Xy {
    return [
      (longitude - this.origin.longitude) * this.kx,
      (latitude - this.origin.latitude) * METRES_PER_DEGREE_LATITUDE,
    ];
  }

  getWay(id: number) {
    return this.ways.get(id);
  }

  /**
  The ways whose extent overlaps a box (south, west, north, east), lowest id first: every way with a point in the
  box or a piece across it, and some that only pass near it.
  */
  within([south, west, north, east]: Box): TrailWay[] {
    return this.extents
      .filter(({ box }) => box[0] <= north && box[2] >= south && box[1] <= east && box[3] >= west)
      .map(({ way }) => way)
      .toSorted((a, b) => a.id - b.id);
  }

  /** Ids of the ways that may be within reach of a position, lowest first. */
  near([x, y]: Xy): number[] {
    return this.grid.get(`${this.cell(x)},${this.cell(y)}`) ?? [];
  }

  /** Whether two ways share a point, so that a rider can go from one to the other. */
  touches(a: number, b: number) {
    return this.connected.get(a)?.has(b) ?? false;
  }
}

type Candidates = {
  // way ids; the first is always OFF
  ids: number[];
  costs: number[];
  // metres between the point and the way
  offsets: number[];
};

const findCandidates = (network: TrailNetwork, xy: Xy[], speed: number[]): Candidates[] =>
  xy.map((p, index) => {
    const before = xy[Math.max(0, index - 1)];
    const after = xy[Math.min(xy.length - 1, index + 1)];
    const hx = after[0] - before[0];
    const hy = after[1] - before[1];
    const hasHeading = length(hx, hy) > HEADING_MIN_METRES;

    const candidates: Candidates = { ids: [OFF], costs: [OFF_COST], offsets: [0] };
    for (const id of network.near(p)) {
      const way = network.getWay(id)!;
      const { distance, dx, dy } = nearestPiece(p, way);
      if (distance > SEARCH_METRES) {
        continue;
      }
      let cost = (distance * distance) / (2 * GPS_SIGMA_METRES * GPS_SIGMA_METRES);
      // positive when moving along the direction the way is drawn in
      const along = hx * dx + hy * dy;
      if (way.kind === 'lift') {
        if (!hasHeading || along < 0 || speed[index] < LIFT_MIN_SPEED) {
          cost += LIFT_UNLIKELY_COST;
        }
      } else {
        if (hasHeading && ((way.oneway === 1 && along < 0) || (way.oneway === -1 && along > 0))) {
          cost += WRONG_WAY_COST;
        }
        if (!way.bike) {
          cost += NOT_BIKE_COST;
        }
      }
      candidates.ids.push(id);
      candidates.costs.push(cost);
      candidates.offsets.push(distance);
    }
    return candidates;
  });

/** The cheapest sequence of ways for the points (Viterbi): for each point, the index of its candidate. */
const findPath = (network: TrailNetwork, candidates: Candidates[]): number[] => {
  let scores = candidates[0].costs;
  const cameFrom: Int32Array[] = [];
  for (let index = 1; index < candidates.length; index++) {
    const previous = candidates[index - 1];
    const current = candidates[index];
    const next: number[] = [];
    const from = new Int32Array(current.ids.length);
    for (let k = 0; k < current.ids.length; k++) {
      const id = current.ids[k];
      let best = Infinity;
      for (let j = 0; j < previous.ids.length; j++) {
        const previousId = previous.ids[j];
        const switchCost =
          previousId === id
            ? 0
            : previousId === OFF || id === OFF || network.touches(previousId, id)
              ? SWITCH_CONNECTED_COST
              : SWITCH_JUMP_COST;
        const score = scores[j] + switchCost;
        // on a tie, the candidate that comes first stays
        if (score >= best) {
          continue;
        }
        best = score;
        from[k] = j;
      }
      next.push(best + current.costs[k]);
    }
    cameFrom.push(from);
    scores = next;
  }

  let state = 0;
  for (let k = 1; k < scores.length; k++) {
    if (scores[k] < scores[state]) {
      state = k;
    }
  }
  const path = [state];
  for (let index = cameFrom.length - 1; index >= 0; index--) {
    state = cameFrom[index][state];
    path.push(state);
  }
  return path.toReversed();
};

type Stretch = {
  // what the stretch is on: ways with the same name are the same trail
  key: string;
  kind: GoproTrailSegment['kind'];
  name: string | null;
  // first and last point
  from: number;
  to: number;
  // names of the short stretches joined to this one
  absorbed: string[];
};

const getConfidence = (offsets: number[], pointCount: number): GoproTrailSegment['confidence'] => {
  const typical = offsets.toSorted((a, b) => a - b)[Math.floor(offsets.length / 2)];
  const share = offsets.length / pointCount;
  if (typical <= HIGH_CONFIDENCE.offset && share >= HIGH_CONFIDENCE.share) {
    return 'high';
  }
  if (typical <= MEDIUM_CONFIDENCE.offset && share >= MEDIUM_CONFIDENCE.share) {
    return 'medium';
  }
  return 'low';
};

const mostCommon = <T>(values: T[]): T => {
  const counts = new Map<T, number>();
  let best = values[0];
  for (const value of values) {
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (count > counts.get(best)!) {
      best = value;
    }
  }
  return best;
};

/**
The trails and lifts along a track, in order. Null when the track is too short or never comes near a way of the
network, which is the case everywhere outside the area of the snapshot.
`timeScale` is real seconds per second of video: more than 1 for a time-lapse.
*/
export const matchTrails = (network: TrailNetwork, track: TrailTrack, timeScale = 1): GoproTrailSegment[] | null => {
  const count = track.t.length;
  if (count < 3) {
    return null;
  }
  const xy = track.latitude.map((latitude, index) => network.project(latitude, track.longitude[index]));
  const candidates = findCandidates(network, xy, track.speed);
  if (candidates.every(({ ids }) => ids.length === 1)) {
    return null;
  }
  const path = findPath(network, candidates);

  const describe = (index: number) => {
    const id = candidates[index].ids[path[index]];
    const way = id === OFF ? undefined : network.getWay(id)!;
    return {
      way,
      offset: candidates[index].offsets[path[index]],
      key: way ? `${way.kind}:${way.name ?? ''}` : 'off',
    };
  };
  const points = track.t.map((_, index) => describe(index));

  const stretches: Stretch[] = [];
  for (const [index, { way, key }] of points.entries()) {
    const last = stretches.at(-1);
    if (last?.key === key) {
      last.to = index;
    } else {
      stretches.push({ key, kind: way?.kind ?? 'off', name: way?.name ?? null, from: index, to: index, absorbed: [] });
    }
  }

  const seconds = (stretch: Stretch) => (track.t[stretch.to] - track.t[stretch.from]) * timeScale;
  const merged: Stretch[] = [];
  for (const stretch of stretches) {
    const last = merged.at(-1);
    if (last && seconds(stretch) < MIN_SEGMENT_SECONDS) {
      last.to = stretch.to;
      if (stretch.name) {
        last.absorbed.push(stretch.name);
      }
    } else if (last?.key === stretch.key) {
      last.to = stretch.to;
    } else {
      merged.push(stretch);
    }
  }
  // a short stretch at the very start has nothing before it to be joined to, so it goes to the one after it
  if (merged.length > 1 && seconds(merged[0]) < MIN_SEGMENT_SECONDS) {
    const [first, second] = merged;
    second.from = first.from;
    second.absorbed.unshift(...(first.name ? [first.name] : []), ...first.absorbed);
    merged.shift();
  }

  /** The way nearest to the point that is clearly closer than the one the point is on, other than a lift or the same trail. */
  const closerWay = (index: number) => {
    const { way, offset } = points[index];
    let best: { name: string | null; offset: number } | undefined;
    for (const [k, id] of candidates[index].ids.entries()) {
      const other = id === OFF ? undefined : network.getWay(id)!;
      const otherOffset = candidates[index].offsets[k];
      if (
        !other ||
        other.kind === 'lift' ||
        other.name === way?.name ||
        otherOffset + CLOSER_WAY.metres > offset ||
        (best && otherOffset >= best.offset)
      ) {
        continue;
      }
      best = { name: other.name, offset: otherOffset };
    }
    return best;
  };

  return merged.map((stretch, index) => {
    // up to where the next one starts, so that no time or distance falls between two segments
    const end = index + 1 < merged.length ? merged[index + 1].from : count - 1;
    const ownIndexes: number[] = [];
    for (let point = stretch.from; point <= stretch.to; point++) {
      if (points[point].key === stretch.key) {
        ownIndexes.push(point);
      }
    }
    const own = ownIndexes.map((point) => points[point]);
    let maxSpeed = 0;
    for (let point = stretch.from; point <= stretch.to; point++) {
      maxSpeed = Math.max(maxSpeed, track.speed[point]);
    }
    let confidence =
      stretch.kind === 'off'
        ? null
        : getConfidence(
            own.map(({ offset }) => offset),
            stretch.to - stretch.from + 1,
          );
    const alternatives = stretch.absorbed;
    if (stretch.kind === 'trail' && stretch.name) {
      const closer = ownIndexes.map((point) => closerWay(point)).filter((way) => way !== undefined);
      if (closer.length >= CLOSER_WAY.share * own.length) {
        confidence = 'low';
        const name = mostCommon(closer.map((way) => way.name));
        if (name) {
          alternatives.unshift(name);
        }
      }
    }
    return {
      start: round(track.t[stretch.from], 2),
      end: round(track.t[end], 2),
      kind: stretch.kind,
      name: stretch.name,
      difficulty: mostCommon(own.map(({ way }) => way?.difficulty ?? null)),
      distance: round(track.distance[end] - track.distance[stretch.from], 1),
      maxSpeed: round(maxSpeed, 2),
      confidence,
      alternatives: [...new Set(alternatives)].filter((name) => name !== stretch.name),
    };
  });
};
