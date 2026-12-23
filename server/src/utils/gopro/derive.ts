import { GoproGpsPoint, GoproRaw, GoproSample } from 'src/utils/gopro/reader.js';
import { GoproTrailSegment, TrailNetwork, isBikeSeason, matchTrails } from 'src/utils/gopro/trails.js';

// Turns the raw readings of a video into what Immich stores and shows:
// HiLights, a cleaned GPS track with its summary, per-second sensor values and sensor events.

export type GoproHilight = {
  // milliseconds from the start of the video
  time: number;
  // which list in the file has it: moov/udta/HMMT, the HLMT records in udta/GPMF, or both
  hmmt: boolean;
  hlmt: boolean;
  // HLMT type, e.g. "MANL"
  type: string | null;
};

/**
The GPS track, about three points per second. A time-lapse has one point per frame at most.
All arrays have the same length.
*/
export type GoproTrack = {
  // seconds from the start of the video
  t: number[];
  latitude: number[];
  longitude: number[];
  // metres
  altitude: number[];
  // m/s
  speed: number[];
  // metres travelled since the first point
  distance: number[];
};

/** Epoch milliseconds (UTC) at the first and last frame, from the GPS clock. */
export type GoproGpsTime = { start: number; end: number };

export type GoproGpsSummary = {
  // metres, along the ground
  distance: number;
  ascent: number;
  descent: number;
  maxAltitude: number;
  minAltitude: number;
  // m/s
  maxSpeed: number;
  averageSpeed: number;
};

/** One value per second of video; null where the sensor has no reading. */
export type GoproSeries = {
  // highest acceleration in g
  gMax: (number | null)[];
  // dBFS
  audioRms: (number | null)[];
  audioPeak: (number | null)[];
  // sideways tilt in degrees, relative to how the camera is usually held in this video
  lean: (number | null)[];
  // wind meter, 0 to 100
  wind: (number | null)[];
  // 1 when the microphone is wet
  micWet: (number | null)[];
};

export type GoproEvents = {
  // `t` is the take-off time in seconds
  airtime: { t: number; duration: number }[];
  impacts: { t: number; g: number }[];
  // the moments that reach GOPRO_LOUD_DBFS, in dBFS
  loud: { t: number; db: number }[];
  // impacts that look like a fall; `g` is the biggest hit of the crash and `speedBefore` is in m/s
  crashes: { t: number; g: number; speedBefore: number }[];
};

export type GoproStats = {
  // highest acceleration in g, after and before smoothing
  maxG: number | null;
  rawPeakG: number | null;
  // seconds
  airtimeTotal: number;
  airtimeLongest: number;
  // dBFS
  audioPeak: number | null;
};

export type GoproData = {
  // seconds
  duration: number;
  // time-lapse and TimeWarp videos: a second of video is more than a second of real time
  timeLapse: boolean;
  muid: string | null;
  camera: { model: string | null; serial: string | null; firmware: string | null };
  settings: GoproRaw['settings'];
  hilights: GoproHilight[];
  // null when the GPS never told the time
  gpsTime: GoproGpsTime | null;
  // both null when the camera had no usable GPS fix
  gps: GoproGpsSummary | null;
  track: GoproTrack | null;
  // null when the video has no sensor data
  series: GoproSeries | null;
  events: GoproEvents;
  stats: GoproStats;
  // the trails and lifts along the track; null without a track, outside the area of the trail data, and in winter
  trails: GoproTrailSegment[] | null;
};

const STANDARD_GRAVITY = 9.80665;

// HMMT and HLMT entries this close together are the same HiLight
const SAME_HILIGHT_MS = 500;

// the GPS clock is right with any fix; a position needs a 3D fix that is not too vague
const MIN_CLOCK_FIX = 2;
const MIN_TRACK_FIX = 3;
const MAX_TRACK_DOP = 10;
// The seconds in the next five values are real time. In a time-lapse, a second of video is many real seconds.
// right after the fix arrives, position, altitude and speed jump around (speeds over 200 km/h were seen)
const FIX_SETTLE_SECONDS = 5;
const TRACK_POINTS_PER_SECOND = 3;
// across a longer hole in the track, distance is measured between the positions instead of from the speed
const TRACK_GAP_SECONDS = 2;
// The frames of a time-lapse are always some seconds apart. Up to this far, the speed readings are still close enough
// together to measure distance from them. It is not 2, so that a frame every 2 seconds is clearly on one side.
const TIME_LAPSE_GAP_SECONDS = 2.5;
// altitude is averaged over this long, and smaller ups and downs than the step are ignored
const ALTITUDE_SMOOTH_SECONDS = 10;
const ALTITUDE_STEP_METRES = 3;
const EARTH_RADIUS_METRES = 6_371_008.8;

const TIME_LAPSE_MIN_SCALE = 1.5;
// a normal video has about 200 accelerometer readings per second, a time-lapse one per frame
const TIME_LAPSE_MAX_ACCL_RATE = 100;

const ACCL_SMOOTH_SECONDS = 0.05;
const AIRTIME_MAX_G = 0.45;
const AIRTIME_MIN_SECONDS = 0.2;
const IMPACT_MIN_G = 4.5;
const IMPACT_MIN_GAP_SECONDS = 1.5;
// A moment is loud when it gets this close to the top of the recording range. The search uses the same limit.
export const GOPRO_LOUD_DBFS = -2;
const LOUD_MIN_GAP_SECONDS = 4;

// A suspected crash is an impact while moving, after which the rider stays nearly stopped, with a sign of a fall:
// either the impact is big, or the camera is thrown out of its usual position.
// Tuned on videos whose crashes the user pointed out; missing a real crash is worse than flagging a stop.
// GPS speed wobbles up to about 0.5 m/s at a standstill, and several real crashes happened at walking pace.
const CRASH_MIN_SPEED_BEFORE = 0.8;
// GPS speed lags about a second, so the second after the impact is looked at too
const CRASH_LOOK_BACK_SECONDS = 2;
const CRASH_LOOK_AHEAD_SECONDS = 1;
// walking pace: a rider who gets up and picks up the bike still counts as stopped
const CRASH_SLOW_SPEED = 1.7;
const CRASH_SLOW_WITHIN_SECONDS = 4;
const CRASH_SLOW_SECONDS = 6;
// enough when the video ends while the rider is still down
const CRASH_SLOW_SECONDS_AT_END = 3;
const CRASH_BIG_G = 6.5;
// degrees away from how the camera is usually held; normal stops stayed within 14
const CRASH_MIN_LEAN = 20;
const CRASH_LEAN_SECONDS = 4;
// further impacts this soon after a crash belong to the same crash
const CRASH_MERGE_SECONDS = 10;

const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const mean = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length;

// Math.max(...values) fails on the hundreds of thousands of readings of a long video
const maxOf = (values: number[]) => {
  let highest = -Infinity;
  for (const value of values) {
    highest = Math.max(highest, value);
  }
  return highest;
};
const minOf = (values: number[]) => -maxOf(values.map((value) => -value));

const asText = (value: string | number | number[] | undefined) =>
  typeof value === 'string' && value.length > 0 ? value : null;

/** Merges the two HiLight lists; entries of different lists within half a second are one HiLight. */
export const mergeHilights = (raw: GoproRaw['hilights'], duration: number): GoproHilight[] => {
  const hilights: GoproHilight[] = raw.hmmt.map((time) => ({ time, hmmt: true, hlmt: false, type: null }));
  for (const record of raw.hlmt) {
    const match = hilights.find((item) => !item.hlmt && Math.abs(item.time - record.time) <= SAME_HILIGHT_MS);
    if (match) {
      match.hlmt = true;
      match.type = record.type || null;
    } else {
      hilights.push({ time: record.time, hmmt: false, hlmt: true, type: record.type || null });
    }
  }
  return hilights.filter((item) => item.time <= duration * 1000).toSorted((a, b) => a.time - b.time);
};

/** Real seconds per second of video, measured with the GPS clock. 1 for a normal video. */
const getTimeScale = (clock: GoproRaw['gpsTimes']) => {
  // Two kinds of reading are behind the real time and are left out: the first one after the camera starts, and one
  // that repeats the time of the reading before it. The last reading of a time-lapse always does that.
  const readings = clock.filter((reading, index) => index > 0 && reading.utc > clock[index - 1].utc);

  // Every reading is compared with the one half the video later, and the middle result counts.
  // A time-lapse of under a second has a reading per frame, so a single late one would change the result a lot.
  const half = Math.floor(readings.length / 2);
  const rates: number[] = [];
  for (let index = 0; half > 0 && index + half < readings.length; index++) {
    const from = readings[index];
    const to = readings[index + half];
    if (to.t > from.t) {
      rates.push((to.utc - from.utc) / 1000 / (to.t - from.t));
    }
  }
  if (rates.length === 0) {
    return 1;
  }
  const scale = median(rates);
  return scale >= TIME_LAPSE_MIN_SCALE ? scale : 1;
};

const distanceBetween = (a: [number, number], b: [number, number]) => {
  const toRadians = Math.PI / 180;
  const dLat = (b[0] - a[0]) * toRadians;
  const dLon = (b[1] - a[1]) * toRadians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toRadians) * Math.cos(b[0] * toRadians) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Keeps the GPS points that can be trusted. `timeScale` is real seconds per second of video. */
export const usableGpsPoints = (points: GoproGpsPoint[], timeScale = 1) => {
  const usable: GoproGpsPoint[] = [];
  // a file that starts with a fix got it before the recording began, so there is nothing to wait for
  let settledAt = -Infinity;
  let hadFix = true;
  for (const point of points) {
    const hasFix = point.fix >= MIN_TRACK_FIX;
    if (hasFix && !hadFix) {
      settledAt = point.t + FIX_SETTLE_SECONDS / timeScale;
    }
    hadFix = hasFix;
    if (hasFix && point.dop < MAX_TRACK_DOP && point.t >= settledAt) {
      usable.push(point);
    }
  }
  return usable;
};

const buildTrack = (points: GoproGpsPoint[], timeScale: number): GoproTrack | null => {
  // by real time, so that the frames of a time-lapse, which are seconds apart, are not averaged into one point
  const buckets = new Map<number, GoproGpsPoint[]>();
  for (const point of points) {
    const index = Math.floor(point.t * timeScale * TRACK_POINTS_PER_SECOND);
    const bucket = buckets.get(index);
    if (bucket) {
      bucket.push(point);
    } else {
      buckets.set(index, [point]);
    }
  }
  if (buckets.size < 2) {
    return null;
  }

  const track: GoproTrack = { t: [], latitude: [], longitude: [], altitude: [], speed: [], distance: [] };
  const gapSeconds = timeScale > 1 ? TIME_LAPSE_GAP_SECONDS : TRACK_GAP_SECONDS;
  let distance = 0;
  for (const index of buckets
    .keys()
    .toArray()
    .toSorted((a, b) => a - b)) {
    const bucket = buckets.get(index)!;
    const t = mean(bucket.map((point) => point.t));
    const latitude = mean(bucket.map((point) => point.latitude));
    const longitude = mean(bucket.map((point) => point.longitude));
    const speed = mean(bucket.map((point) => point.speed));

    const previous = track.t.length - 1;
    if (previous >= 0) {
      const seconds = (t - track.t[previous]) * timeScale;
      distance +=
        seconds > gapSeconds
          ? distanceBetween([track.latitude[previous], track.longitude[previous]], [latitude, longitude])
          : ((track.speed[previous] + speed) / 2) * seconds;
    }

    track.t.push(t);
    track.latitude.push(latitude);
    track.longitude.push(longitude);
    track.altitude.push(mean(bucket.map((point) => point.altitude)));
    track.speed.push(speed);
    track.distance.push(distance);
  }
  return track;
};

/** Track points per second of real time: three, or fewer when the frames of a time-lapse are further apart. */
const getPointRate = (track: GoproTrack, timeScale: number) => {
  if (timeScale === 1) {
    return TRACK_POINTS_PER_SECOND;
  }
  const steps = track.t.slice(1).map((t, index) => (t - track.t[index]) * timeScale);
  return Math.min(TRACK_POINTS_PER_SECOND, 1 / median(steps));
};

const getClimb = (track: GoproTrack, timeScale: number) => {
  // a moving average first, so that GPS noise does not add up to metres of climbing.
  // Near the two ends the window shrinks on both sides, which keeps a steady slope where it is.
  // The point rate of a time-lapse is measured, so a little is added before rounding down: 2.5 points are 2,
  // and 4.999 points are 5.
  const half = Math.floor((ALTITUDE_SMOOTH_SECONDS * getPointRate(track, timeScale)) / 2 + 0.25);
  const last = track.altitude.length - 1;
  const smooth = track.altitude.map((_, index) => {
    const reach = Math.min(half, index, last - index);
    return mean(track.altitude.slice(index - reach, index + reach + 1));
  });

  let ascent = 0;
  let descent = 0;
  let reference = smooth[0];
  const count = (altitude: number) => {
    if (altitude > reference) {
      ascent += altitude - reference;
    } else {
      descent += reference - altitude;
    }
    reference = altitude;
  };
  for (const altitude of smooth) {
    // smaller ups and downs are noise
    if (Math.abs(altitude - reference) >= ALTITUDE_STEP_METRES) {
      count(altitude);
    }
  }
  // what is left at the end, so that descent minus ascent is the drop from start to end
  count(smooth[last]);
  return { ascent, descent };
};

const roundTrack = (track: GoproTrack): GoproTrack => ({
  t: track.t.map((value) => round(value, 2)),
  latitude: track.latitude.map((value) => round(value, 6)),
  longitude: track.longitude.map((value) => round(value, 6)),
  altitude: track.altitude.map((value) => round(value, 1)),
  speed: track.speed.map((value) => round(value, 2)),
  distance: track.distance.map((value) => round(value, 1)),
});

const getGpsTime = (clock: GoproRaw['gpsTimes'], duration: number, timeScale: number): GoproGpsTime | null => {
  // the first reading after the camera starts is not reliable
  const readings = clock.length > 1 ? clock.slice(1) : clock;
  if (readings.length === 0) {
    return null;
  }
  const start = Math.round(median(readings.map((reading) => reading.utc - reading.t * timeScale * 1000)));
  return { start, end: Math.round(start + duration * timeScale * 1000) };
};

const getGpsSummary = (track: GoproTrack, timeScale: number): GoproGpsSummary => {
  const distance = track.distance.at(-1)!;
  const seconds = (track.t.at(-1)! - track.t[0]) * timeScale;
  const { ascent, descent } = getClimb(track, timeScale);

  return {
    distance: round(distance, 1),
    ascent: round(ascent, 1),
    descent: round(descent, 1),
    maxAltitude: round(maxOf(track.altitude), 1),
    minAltitude: round(minOf(track.altitude), 1),
    maxSpeed: round(maxOf(track.speed), 2),
    averageSpeed: seconds > 0 ? round(distance / seconds, 2) : 0,
  };
};

/** Calls `combine` with the readings of each second of video; seconds without readings give null. */
const perSecond = (samples: GoproSample[], seconds: number, combine: (rows: number[][]) => number | null) => {
  const buckets: number[][][] = Array.from({ length: seconds }, () => []);
  for (const sample of samples) {
    buckets[Math.floor(sample.t)]?.push(sample.v);
  }
  return buckets.map((rows) => (rows.length > 0 ? combine(rows) : null));
};

// the average of the last `width` values
const smoothTrailing = (values: number[], width: number) => {
  const result: number[] = [];
  let total = 0;
  for (const [index, value] of values.entries()) {
    total += value;
    if (index >= width) {
      total -= values[index - width];
    }
    result.push(total / Math.min(index + 1, width));
  }
  return result;
};

const findAirtime = (times: number[], g: number[]) => {
  const airtime: GoproEvents['airtime'] = [];
  let start: number | null = null;
  for (const [index, value] of g.entries()) {
    const t = times[index];
    if (value < AIRTIME_MAX_G) {
      start ??= t;
    } else if (start !== null) {
      if (t - start >= AIRTIME_MIN_SECONDS) {
        airtime.push({ t: round(start, 2), duration: round(t - start, 2) });
      }
      start = null;
    }
  }
  return airtime;
};

const findImpacts = (times: number[], g: number[]) => {
  const impacts: GoproEvents['impacts'] = [];
  for (let index = 1; index < g.length - 1; index++) {
    const value = g[index];
    // compare what will be shown, so that a 4.46 g hit shown as 4.5 counts
    if (round(value, 1) < IMPACT_MIN_G || value < g[index - 1] || value < g[index + 1]) {
      continue;
    }
    const last = impacts.at(-1);
    if (last && times[index] - last.t < IMPACT_MIN_GAP_SECONDS) {
      // the same hit: keep its highest peak
      if (value > last.g) {
        impacts[impacts.length - 1] = { t: times[index], g: value };
      }
      continue;
    }
    impacts.push({ t: times[index], g: value });
  }
  return impacts.map((impact) => ({ t: round(impact.t, 2), g: round(impact.g, 1) }));
};

const findLoud = (audio: GoproSample[]) => {
  const loud: GoproEvents['loud'] = [];
  const byLevel = audio
    // compare what will be shown, like the peak of the video that the search looks at
    .filter((sample) => sample.v.length > 1 && round(sample.v[1], 1) >= GOPRO_LOUD_DBFS)
    .toSorted((a, b) => b.v[1] - a.v[1] || b.t - a.t);
  for (const sample of byLevel) {
    if (loud.every((item) => Math.abs(item.t - sample.t) > LOUD_MIN_GAP_SECONDS)) {
      loud.push({ t: sample.t, db: sample.v[1] });
    }
  }
  return loud.map((item) => ({ t: round(item.t, 1), db: round(item.db, 1) })).toSorted((a, b) => a.t - b.t);
};

const findCrashes = (impacts: GoproEvents['impacts'], track: GoproTrack | null, lean: (number | null)[]) => {
  const crashes: GoproEvents['crashes'] = [];
  if (!track) {
    return crashes;
  }

  // average speed of each second of video; null where there is no GPS
  const seconds = lean.length;
  const totals = Array.from({ length: seconds }, () => ({ sum: 0, count: 0 }));
  for (const [index, t] of track.t.entries()) {
    const total = totals[Math.floor(t)];
    if (!total) {
      continue;
    }

    total.sum += track.speed[index];
    total.count++;
  }
  const speeds = totals.map(({ sum, count }) => (count > 0 ? sum / count : null));
  const isSlow = (index: number) => {
    const speed = speeds[index];
    return speed !== null && speed < CRASH_SLOW_SPEED;
  };

  for (const impact of impacts) {
    const last = crashes.at(-1);
    if (last && impact.t - last.t < CRASH_MERGE_SECONDS) {
      last.g = Math.max(last.g, impact.g);
      continue;
    }

    let speedBefore = 0;
    for (const [index, t] of track.t.entries()) {
      if (t >= impact.t - CRASH_LOOK_BACK_SECONDS && t <= impact.t + CRASH_LOOK_AHEAD_SECONDS) {
        speedBefore = Math.max(speedBefore, track.speed[index]);
      }
    }
    if (speedBefore < CRASH_MIN_SPEED_BEFORE) {
      continue;
    }

    // a long enough run of slow seconds that starts soon after the impact. Every start in that window is tried:
    // a rider at walking pace can be slow in the second of the impact, slide on for a second, and then stop
    const second = Math.floor(impact.t);
    let stopped = false;
    for (let from = second; from < seconds && from <= impact.t + CRASH_SLOW_WITHIN_SECONDS && !stopped; from++) {
      let to = from;
      while (to < seconds && isSlow(to)) {
        to++;
      }
      const slowSeconds = to - from;
      stopped = slowSeconds >= CRASH_SLOW_SECONDS || (to >= seconds - 1 && slowSeconds >= CRASH_SLOW_SECONDS_AT_END);
    }
    if (!stopped) {
      continue;
    }

    const thrown = lean
      .slice(second, second + CRASH_LEAN_SECONDS)
      .some((degrees) => degrees !== null && Math.abs(degrees) >= CRASH_MIN_LEAN);
    if (impact.g >= CRASH_BIG_G || thrown) {
      crashes.push({ t: impact.t, g: impact.g, speedBefore: round(speedBefore, 2) });
    }
  }
  return crashes;
};

const getLean = (gravity: GoproSample[], seconds: number) => {
  const roll = perSecond(gravity, seconds, (rows) => {
    const x = mean(rows.map((row) => row[0]));
    const y = mean(rows.map((row) => row[1]));
    return (Math.atan2(x, y) * 180) / Math.PI;
  });
  const known = roll.filter((value) => value !== null);
  if (known.length === 0) {
    return roll;
  }
  const usual = median(known);
  // keep the difference between -180 and 180
  return roll.map((value) => (value === null ? null : Math.round(((((value - usual + 180) % 360) + 360) % 360) - 180)));
};

/**
Derives everything Immich keeps for a GoPro video from the raw readings.
`trails` is the network to match the track against; without it there are no trails.
*/
export function deriveGopro(raw: GoproRaw, trails?: TrailNetwork): GoproData {
  const { duration } = raw;
  const seconds = Math.ceil(duration);
  // a trimmed file carries a little telemetry from before its first frame and after its last
  const shown = <T extends { t: number }>(samples: T[]) => samples.filter(({ t }) => t >= 0 && t < duration);

  const accl = shown(raw.accl).filter((sample) => sample.v.length >= 3);
  const gravity = shown(raw.gravity).filter((sample) => sample.v.length >= 3);
  const audio = shown(raw.audioLevel);
  const wind = shown(raw.wind);
  const micWet = shown(raw.micWet);
  const clock = shown(raw.gpsTimes).filter((reading) => reading.fix >= MIN_CLOCK_FIX);

  const timeScale = getTimeScale(clock);
  const acclSeconds = accl.length > 1 ? accl.at(-1)!.t - accl[0].t : 0;
  const acclRate = acclSeconds > 0 ? (accl.length - 1) / acclSeconds : 0;
  const timeLapse = timeScale > 1 || (acclRate > 0 && acclRate < TIME_LAPSE_MAX_ACCL_RATE);

  const track = buildTrack(shown(usableGpsPoints(raw.gps, timeScale)), timeScale);
  // trails are matched on the track as it is stored, so that matching it again later gives the same result
  const storedTrack = track ? roundTrack(track) : null;

  const times = accl.map((sample) => sample.t);
  const rawG = accl.map((sample) => Math.hypot(sample.v[0], sample.v[1], sample.v[2]) / STANDARD_GRAVITY);
  const g = smoothTrailing(rawG, Math.max(1, Math.round(acclRate * ACCL_SMOOTH_SECONDS)));

  // a time-lapse has far too few readings to see a jump or a hit
  const airtime = timeLapse ? [] : findAirtime(times, g);
  const impacts = timeLapse ? [] : findImpacts(times, g);
  const audioPeak = perSecond(audio, seconds, (rows) => round(Math.max(...rows.map((row) => row[1] ?? row[0])), 1));
  const audioPeaks = audioPeak.filter((value) => value !== null);

  const lean = getLean(gravity, seconds);
  const gpsTime = getGpsTime(clock, duration, timeScale);

  const hasSensors = accl.length > 0 || gravity.length > 0 || audio.length > 0;
  const series: GoproSeries | null = hasSensors
    ? {
        gMax: perSecond(
          g.map((value, index) => ({ t: times[index], v: [value] })),
          seconds,
          (rows) => round(Math.max(...rows.map((row) => row[0])), 2),
        ),
        audioRms: perSecond(audio, seconds, (rows) => round(Math.max(...rows.map((row) => row[0])), 1)),
        audioPeak,
        lean,
        wind: perSecond(wind, seconds, (rows) => Math.max(...rows.map((row) => row[1] ?? 0))),
        micWet: perSecond(micWet, seconds, (rows) => Math.max(...rows.map((row) => row[0]))),
      }
    : null;

  return {
    duration: round(duration, 3),
    timeLapse,
    muid: raw.muid,
    camera: {
      model: asText(raw.settings.MINF),
      serial: asText(raw.settings.CASN),
      firmware: asText(raw.settings.FMWR),
    },
    settings: raw.settings,
    hilights: mergeHilights(raw.hilights, duration),
    gpsTime,
    gps: track ? getGpsSummary(track, timeScale) : null,
    track: storedTrack,
    series,
    events: {
      airtime,
      impacts,
      loud: findLoud(audio),
      crashes: findCrashes(impacts, track, lean),
    },
    stats: {
      maxG: g.length > 0 ? round(maxOf(g), 2) : null,
      rawPeakG: rawG.length > 0 ? round(maxOf(rawG), 1) : null,
      airtimeTotal: round(
        airtime.reduce((total, item) => total + item.duration, 0),
        2,
      ),
      airtimeLongest: Math.max(0, ...airtime.map((item) => item.duration)),
      audioPeak: audioPeaks.length > 0 ? maxOf(audioPeaks) : null,
    },
    trails:
      storedTrack && trails && (!gpsTime || isBikeSeason(gpsTime.start))
        ? matchTrails(trails, storedTrack, timeScale)
        : null,
  };
}
