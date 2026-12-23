import { describe, expect, it } from 'vitest';
import { deriveGopro, mergeHilights, usableGpsPoints } from 'src/utils/gopro/derive.js';
import { GoproGpsPoint, GoproRaw, GoproSample } from 'src/utils/gopro/reader.js';
import { TrailNetwork } from 'src/utils/gopro/trails.js';

const GRAVITY = 9.80665;
const START = Date.UTC(2025, 6, 15, 2, 23, 48);

const makeRaw = (raw: Partial<GoproRaw>): GoproRaw => ({
  duration: 10,
  muid: null,
  settings: {},
  hilights: { hmmt: [], hlmt: [] },
  telemetryPayloads: 0,
  gps: [],
  gpsTimes: [],
  accl: [],
  gravity: [],
  audioLevel: [],
  wind: [],
  micWet: [],
  ...raw,
});

const hlmt = (time: number) => ({
  time,
  in: time,
  out: time,
  latitude: 0,
  longitude: 0,
  altitude: 0,
  type: 'MANL',
  confidence: 100,
  score: 100,
});

/** GPS points at 18 per second, heading north from Whistler. */
const makeGps = (
  seconds: number,
  values: (t: number) => Partial<GoproGpsPoint> = () => ({}),
  from = 0,
): GoproGpsPoint[] => {
  const points: GoproGpsPoint[] = [];
  let latitude = 50.1;
  for (let index = Math.round(from * 18); index < seconds * 18; index++) {
    const t = index / 18;
    const point = {
      t,
      latitude,
      longitude: -122.95,
      altitude: 700,
      speed: 5,
      speed3d: 5,
      fix: 3,
      dop: 1.5,
      ...values(t),
    };
    // one degree of latitude is about 111.2 km
    latitude += point.speed / 18 / 111_195;
    points.push({ ...point, latitude: point.latitude });
  }
  return points;
};

/** Accelerometer readings at 200 per second; `g` gives the size of the acceleration at time t. */
const makeAccl = (seconds: number, g: (t: number) => number, from = 0): GoproSample[] => {
  const samples: GoproSample[] = [];
  for (let index = Math.round(from * 200); index < seconds * 200; index++) {
    const t = index / 200;
    samples.push({ t, v: [0, 0, g(t) * GRAVITY] });
  }
  return samples;
};

/** Gravity readings at 60 per second; `degrees` is how far the camera is tipped sideways at time t. */
const makeGravity = (seconds: number, degrees: (t: number) => number): GoproSample[] => {
  const samples: GoproSample[] = [];
  for (let index = 0; index < seconds * 60; index++) {
    const t = index / 60;
    const radians = (degrees(t) * Math.PI) / 180;
    samples.push({ t, v: [Math.sin(radians), Math.cos(radians), 0] });
  }
  return samples;
};

const clockEachSecond = (seconds: number, start = START) =>
  Array.from({ length: seconds }, (_, t) => ({ t, utc: start + t * 1000, fix: 3 }));

const FRAME_SECONDS = 1001 / 30_000;

/**
A time-lapse as the camera writes it: each frame has one GPS point, one clock reading and one accelerometer reading.
`interval` is the real seconds between two frames. The first frame is taken at START.
*/
const makeTimeLapse = (
  frames: number,
  interval: number,
  values: (frame: number) => Partial<GoproGpsPoint> = () => ({}),
) => {
  const gps: GoproGpsPoint[] = [];
  let latitude = 50.1;
  for (let frame = 0; frame < frames; frame++) {
    const point = {
      t: frame * FRAME_SECONDS,
      latitude,
      longitude: -122.95,
      altitude: 700,
      speed: 5,
      speed3d: 5,
      fix: 3,
      dop: 1.5,
      ...values(frame),
    };
    latitude += (point.speed * interval) / 111_195;
    gps.push(point);
  }
  // as in real files: the first reading is behind, the last one repeats the one before it, and the rest are
  // some hundredths of a second off
  const gpsTimes = gps.map(({ t }, frame) => ({
    t,
    utc: frame === 0 ? START - 1400 : START + Math.min(frame, frames - 2) * interval * 1000 + [0, 35, 15][frame % 3],
    fix: 3,
  }));
  const accl = gps.map(({ t }) => ({ t, v: [0, 0, GRAVITY] }));
  return { duration: frames * FRAME_SECONDS, gps, gpsTimes, accl };
};

describe('mergeHilights', () => {
  it('should treat entries of the two lists within half a second as one HiLight', () => {
    const result = mergeHilights({ hmmt: [178_444, 5000], hlmt: [hlmt(178_428), hlmt(476_492)] }, 600);
    expect(result).toEqual([
      { time: 5000, hmmt: true, hlmt: false, type: null },
      { time: 178_444, hmmt: true, hlmt: true, type: 'MANL' },
      { time: 476_492, hmmt: false, hlmt: true, type: 'MANL' },
    ]);
  });

  it('should drop a HiLight after the end of the video', () => {
    expect(mergeHilights({ hmmt: [1000, 2553], hlmt: [] }, 1.7)).toEqual([
      { time: 1000, hmmt: true, hlmt: false, type: null },
    ]);
  });
});

describe('usableGpsPoints', () => {
  it('should keep everything when the file starts with a good fix', () => {
    const points = makeGps(3);
    expect(usableGpsPoints(points)).toHaveLength(points.length);
  });

  it('should skip the first seconds after the fix arrives', () => {
    const points = makeGps(20, (t) => ({ fix: t < 2 ? 0 : 3 }));
    const usable = usableGpsPoints(points);
    expect(usable[0].t).toBeCloseTo(7, 5);
    expect(usable.at(-1)).toBe(points.at(-1));
  });

  it('should wait again when the fix is lost and comes back', () => {
    const points = makeGps(30, (t) => ({ fix: t >= 10 && t < 12 ? 2 : 3 }));
    const usable = usableGpsPoints(points);
    expect(usable.filter((point) => point.t >= 10 && point.t < 17)).toEqual([]);
    expect(usable.some((point) => point.t < 10)).toBe(true);
    expect(usable.some((point) => point.t >= 17)).toBe(true);
  });

  it('should drop vague points without waiting afterwards', () => {
    const points = makeGps(10, (t) => ({ dop: t >= 4 && t < 5 ? 12 : 1.5 }));
    const usable = usableGpsPoints(points);
    expect(usable).toHaveLength(points.length - 18);
    expect(usable.some((point) => point.t >= 5 && point.t < 6)).toBe(true);
  });

  it('should wait five real seconds in a time-lapse, not five seconds of video', () => {
    // a frame every 2 seconds, and the fix arrives at frame 2
    const { gps } = makeTimeLapse(30, 2, (frame) => ({ fix: frame < 2 ? 0 : 3 }));
    const usable = usableGpsPoints(gps, 2 / FRAME_SECONDS);
    // frames 2, 3 and 4 are within 5 seconds of the fix
    expect(usable[0]).toBe(gps[5]);
    expect(usable).toHaveLength(25);
  });
});

describe('deriveGopro', () => {
  // a trail along the track of makeGps, from just south of its start to 300 m north
  const network = new TrailNetwork([
    {
      id: 1,
      kind: 'trail',
      type: 'path',
      name: 'Test Trail',
      difficulty: 'blue',
      oneway: 0,
      bike: true,
      points: [
        [50.0995, -122.95],
        [50.1027, -122.95],
      ],
    },
  ]);

  it('should match the track against the trails', () => {
    const data = deriveGopro(makeRaw({ duration: 20, gps: makeGps(20) }), network);

    expect(data.trails).toEqual([
      expect.objectContaining({ kind: 'trail', name: 'Test Trail', difficulty: 'blue', confidence: 'high' }),
    ]);
    expect(data.trails![0].start).toBe(data.track!.t[0]);
    expect(data.trails![0].end).toBe(data.track!.t.at(-1));
    expect(data.trails![0].distance).toBeCloseTo(data.gps!.distance, 0);
  });

  it('should have no trails without a track or without the trail network', () => {
    expect(deriveGopro(makeRaw({ duration: 20 }), network).trails).toBeNull();
    expect(deriveGopro(makeRaw({ duration: 20, gps: makeGps(20) })).trails).toBeNull();
  });

  it.each([
    { time: '2025-05-20T20:00:00Z', matched: true },
    { time: '2024-10-12T20:00:00Z', matched: true },
    { time: '2024-11-02T20:00:00Z', matched: false },
    { time: '2025-04-17T23:15:00Z', matched: false },
  ])('should match trails only in the months without snow ($time)', ({ time, matched }) => {
    const raw = makeRaw({ duration: 20, gps: makeGps(20), gpsTimes: clockEachSecond(20, Date.parse(time)) });
    expect(deriveGopro(raw, network).trails !== null).toBe(matched);
  });

  it('should have no trails for a track away from every trail', () => {
    const gps = makeGps(20, () => ({ longitude: -120 }));

    expect(deriveGopro(makeRaw({ duration: 20, gps }), network).trails).toBeNull();
  });

  it('should report only HiLights and camera for a video without telemetry', () => {
    const result = deriveGopro(
      makeRaw({
        muid: 'abcd',
        settings: { MINF: 'HERO9 Black', CASN: 'C344', FMWR: 'HD9.01.01.72.00', PIMX: 1600 },
        hilights: { hmmt: [3000], hlmt: [] },
      }),
    );

    expect(result).toMatchObject({
      duration: 10,
      timeLapse: false,
      muid: 'abcd',
      camera: { model: 'HERO9 Black', serial: 'C344', firmware: 'HD9.01.01.72.00' },
      hilights: [{ time: 3000, hmmt: true, hlmt: false, type: null }],
      gpsTime: null,
      gps: null,
      track: null,
      series: null,
      events: { airtime: [], impacts: [], loud: [], crashes: [] },
      stats: { maxG: null, rawPeakG: null, airtimeTotal: 0, airtimeLongest: 0, audioPeak: null },
    });
    expect(result.settings.PIMX).toBe(1600);
  });

  it('should build a track of about three points per second and its summary', () => {
    const gps = makeGps(20, (t) => ({ altitude: 800 - 2 * t }));
    const result = deriveGopro(makeRaw({ duration: 20, gps, gpsTimes: clockEachSecond(20) }));

    const track = result.track!;
    expect(track.t).toHaveLength(60);
    expect(track.latitude).toHaveLength(60);
    expect(track.distance[0]).toBe(0);
    expect(track.speed.every((speed) => speed === 5)).toBe(true);
    // 5 m/s from the first track point to the last one
    expect(result.gps!.distance).toBeCloseTo(5 * (track.t.at(-1)! - track.t[0]), 0);
    expect(result.gps).toMatchObject({ maxSpeed: 5, averageSpeed: 5, ascent: 0 });
    expect(result.gps!.maxAltitude).toBeCloseTo(799.7, 0);
    expect(result.gps!.minAltitude).toBeCloseTo(760.3, 0);
    // 2 m down each second, from the first track point to the last one
    expect(result.gps!.descent).toBeCloseTo(2 * (track.t.at(-1)! - track.t[0]), 0);
    expect(result.gpsTime).toEqual({ start: START, end: START + 20_000 });
  });

  it('should measure distance from the speed, so that a jumping position adds nothing', () => {
    const gps = makeGps(20, (t) => ({ speed: 0, latitude: 50.1 + (Math.round(t * 18) % 2) * 0.0001 }));
    const result = deriveGopro(makeRaw({ duration: 20, gps, gpsTimes: clockEachSecond(20) }));
    expect(result.gps).toMatchObject({ distance: 0, maxSpeed: 0, averageSpeed: 0 });
  });

  it('should leave out the garbage right after the GPS gets its fix', () => {
    const gps = makeGps(30, (t) => ({ fix: t < 3 ? 0 : 3, speed: t >= 3 && t < 5 ? 60 : 5 }));
    const result = deriveGopro(makeRaw({ duration: 30, gps, gpsTimes: clockEachSecond(30) }));

    expect(result.track!.t[0]).toBeGreaterThanOrEqual(8);
    expect(result.gps!.maxSpeed).toBe(5);
    // the clock is still good: the time of the first frame does not depend on the track
    expect(result.gpsTime!.start).toBe(START);
  });

  it('should tell the time even when there is no usable position', () => {
    const gps = makeGps(10, () => ({ fix: 2, dop: 25 }));
    const gpsTimes = clockEachSecond(10).map((reading) => ({ ...reading, fix: 2 }));
    const result = deriveGopro(makeRaw({ gps, gpsTimes }));

    expect(result.gps).toBeNull();
    expect(result.track).toBeNull();
    expect(result.gpsTime).toEqual({ start: START, end: START + 10_000 });
  });

  it('should find airtime and impacts in the accelerometer readings', () => {
    const accl = makeAccl(10, (t) => {
      if (t >= 2 && t < 2.5) {
        return 0.1;
      }
      // too short to be a jump
      if (t >= 4 && t < 4.1) {
        return 0.1;
      }
      if (t >= 5 && t < 5.1) {
        return 8;
      }
      // the same hit bouncing: within 1.5 s of the bigger peak
      if (t >= 5.6 && t < 5.7) {
        return 6;
      }
      if (t >= 8 && t < 8.1) {
        return 4;
      }
      return 1;
    });

    const result = deriveGopro(makeRaw({ accl }));

    expect(result.events.airtime).toHaveLength(1);
    expect(result.events.airtime[0].t).toBeCloseTo(2.03, 1);
    expect(result.events.airtime[0].duration).toBeCloseTo(0.49, 1);
    expect(result.events.impacts).toHaveLength(1);
    expect(result.events.impacts[0].t).toBeCloseTo(5.05, 1);
    expect(result.events.impacts[0].g).toBe(8);
    expect(result.stats).toMatchObject({ maxG: 8, rawPeakG: 8, airtimeLongest: result.events.airtime[0].duration });
    expect(result.series!.gMax).toHaveLength(10);
    expect(result.series!.gMax[5]).toBe(8);
    expect(result.series!.gMax[8]).toBe(4);
    expect(result.series!.gMax[0]).toBe(1);
  });

  it('should count an impact that shows as 4.5 g', () => {
    const accl = makeAccl(4, (t) => (t >= 2 && t < 2.1 ? 4.46 : 1));
    expect(deriveGopro(makeRaw({ duration: 4, accl })).events.impacts).toEqual([{ t: expect.any(Number), g: 4.5 }]);
  });

  it('should report a crash when a big impact is followed by a stop', () => {
    const accl = makeAccl(15, (t) => (t >= 5 && t < 5.1 ? 8 : 1));
    const crashed = makeGps(15, (t) => ({ speed: t < 5.1 ? 8 : 0 }));
    const rodeOn = makeGps(15, () => ({ speed: 8 }));
    const gpsTimes = clockEachSecond(15);

    const crash = deriveGopro(makeRaw({ duration: 15, accl, gps: crashed, gpsTimes }));
    const noCrash = deriveGopro(makeRaw({ duration: 15, accl, gps: rodeOn, gpsTimes }));

    expect(crash.events.crashes).toEqual([{ t: crash.events.impacts[0].t, g: 8, speedBefore: 8 }]);
    expect(noCrash.events.impacts).toHaveLength(1);
    expect(noCrash.events.crashes).toEqual([]);
  });

  it('should not call an ordinary impact before a stop a crash', () => {
    const accl = makeAccl(15, (t) => (t >= 5 && t < 5.1 ? 5.5 : 1));
    const gps = makeGps(15, (t) => ({ speed: t < 5.1 ? 8 : 0 }));
    const gravity = makeGravity(15, () => 10);
    const result = deriveGopro(makeRaw({ duration: 15, accl, gps, gravity, gpsTimes: clockEachSecond(15) }));

    expect(result.events.impacts).toHaveLength(1);
    expect(result.events.crashes).toEqual([]);
  });

  it('should report a crash when an ordinary impact throws the camera over', () => {
    const accl = makeAccl(15, (t) => (t >= 5 && t < 5.1 ? 5.5 : 1));
    // walking pace before the fall, as on a slow technical section
    const gps = makeGps(15, (t) => ({ speed: t < 5.1 ? 1.5 : 0 }));
    const gravity = makeGravity(15, (t) => (t >= 6 && t < 8 ? 40 : 10));
    const result = deriveGopro(makeRaw({ duration: 15, accl, gps, gravity, gpsTimes: clockEachSecond(15) }));

    expect(result.events.crashes).toEqual([{ t: result.events.impacts[0].t, g: 5.5, speedBefore: 1.5 }]);
  });

  it('should not call it a crash when the camera tilts long after the impact', () => {
    const accl = makeAccl(20, (t) => (t >= 5 && t < 5.1 ? 5.5 : 1));
    const gps = makeGps(20, (t) => ({ speed: t < 5.1 ? 8 : 0 }));
    // the rider takes the helmet off ten seconds after stopping
    const gravity = makeGravity(20, (t) => (t >= 15 ? 90 : 10));
    const result = deriveGopro(makeRaw({ duration: 20, accl, gps, gravity, gpsTimes: clockEachSecond(20) }));
    expect(result.events.crashes).toEqual([]);
  });

  it('should not call it a crash when the rider rides on after a moment', () => {
    const accl = makeAccl(20, (t) => (t >= 5 && t < 5.1 ? 8 : 1));
    const gps = makeGps(20, (t) => ({ speed: t >= 5.1 && t < 8 ? 0 : 8 }));
    const result = deriveGopro(makeRaw({ duration: 20, accl, gps, gpsTimes: clockEachSecond(20) }));
    expect(result.events.crashes).toEqual([]);
  });

  it('should find the stop of a rider who was already slow and slides on for a second', () => {
    const accl = makeAccl(20, (t) => (t >= 5 && t < 5.1 ? 8 : 1));
    const gps = makeGps(20, (t) => {
      if (t < 6) {
        return { speed: 1.6 };
      }
      return { speed: t < 7 ? 2 : 0 };
    });
    const result = deriveGopro(makeRaw({ duration: 20, accl, gps, gpsTimes: clockEachSecond(20) }));
    expect(result.events.crashes).toHaveLength(1);
  });

  it('should count a crash when the video ends while the rider is still down', () => {
    const accl = makeAccl(10, (t) => (t >= 5 && t < 5.1 ? 8 : 1));
    const gps = makeGps(10, (t) => ({ speed: t < 5.1 ? 8 : 0 }));
    const result = deriveGopro(makeRaw({ duration: 10, accl, gps, gpsTimes: clockEachSecond(10) }));
    expect(result.events.crashes).toHaveLength(1);
  });

  it('should report the hits of one crash once, with the biggest of them', () => {
    const accl = makeAccl(20, (t) => {
      if (t >= 5 && t < 5.1) {
        return 7;
      }
      return t >= 7 && t < 7.1 ? 10 : 1;
    });
    const gps = makeGps(20, (t) => ({ speed: t < 5.1 ? 8 : 0 }));
    const result = deriveGopro(makeRaw({ duration: 20, accl, gps, gpsTimes: clockEachSecond(20) }));

    expect(result.events.impacts).toHaveLength(2);
    expect(result.events.crashes).toEqual([{ t: result.events.impacts[0].t, g: 10, speedBefore: 8 }]);
  });

  it('should not call an impact while standing still a crash', () => {
    const accl = makeAccl(15, (t) => (t >= 5 && t < 5.1 ? 8 : 1));
    const gps = makeGps(15, () => ({ speed: 0.3 }));
    const result = deriveGopro(makeRaw({ duration: 15, accl, gps, gpsTimes: clockEachSecond(15) }));
    expect(result.events.crashes).toEqual([]);
  });

  it('should find every moment that reaches the loud limit, at least four seconds apart', () => {
    const audioLevel: GoproSample[] = [];
    for (let index = 0; index < 300; index++) {
      const t = index / 10;
      const peaks: Record<number, number> = { 30: -1, 45: -1.5, 100: -2.04, 160: -2.06, 220: -7, 280: 0 };
      audioLevel.push({ t, v: [-30, peaks[index] ?? -20] });
    }

    const result = deriveGopro(makeRaw({ duration: 30, audioLevel }));

    // 4.5 s is within four seconds of the louder 3.0 s
    expect(result.events.loud).toEqual([
      { t: 3, db: -1 },
      // -2.04 shows as -2.0 and counts, -2.06 does not
      { t: 10, db: -2 },
      { t: 28, db: 0 },
    ]);
    expect(result.stats.audioPeak).toBe(0);
    expect(result.series!.audioPeak[3]).toBe(-1);
    expect(result.series!.audioRms[3]).toBe(-30);
  });

  it('should give the tilt relative to how the camera is usually held', () => {
    const gravity: GoproSample[] = [];
    for (let index = 0; index < 600; index++) {
      const t = index / 60;
      // mounted 10 degrees off, and tipped 45 degrees further during second 7
      const degrees = Math.floor(t) === 7 ? 55 : 10;
      const radians = (degrees * Math.PI) / 180;
      gravity.push({ t, v: [Math.sin(radians), Math.cos(radians), 0] });
    }

    const { lean } = deriveGopro(makeRaw({ gravity })).series!;

    expect(lean).toHaveLength(10);
    expect(lean[0]).toBe(0);
    expect(lean[7]).toBe(45);
  });

  it('should take the highest wind and wet-microphone reading of each second', () => {
    const wind = [0, 0.5, 1, 1.5].map((t) => ({ t, v: [1, t === 0.5 ? 85 : 10] }));
    const micWet = [0, 0.5, 1, 1.5].map((t) => ({ t, v: [t === 1.5 ? 1 : 0, 0, 0] }));
    const accl = makeAccl(2, () => 1);

    const { series } = deriveGopro(makeRaw({ duration: 2, accl, wind, micWet }));

    expect(series!.wind).toEqual([85, 10]);
    expect(series!.micWet).toEqual([0, 1]);
  });

  it('should ignore telemetry from before the first frame and after the last of a trimmed file', () => {
    // hits half a second before the first frame and right after the last one
    const accl = makeAccl(6, (t) => ((t >= -0.6 && t < -0.5) || (t >= 5.2 && t < 5.3) ? 8 : 1), -1);
    const gps = makeGps(6, (t) => ({ speed: t < 0 || t >= 5 ? 20 : 5 }), -1);

    const result = deriveGopro(makeRaw({ duration: 5, accl, gps, gpsTimes: clockEachSecond(5) }));

    expect(result.events.impacts).toEqual([]);
    expect(result.stats.maxG).toBe(1);
    expect(result.series!.gMax).toHaveLength(5);
    expect(result.gps!.maxSpeed).toBe(5);
    expect(result.track!.t[0]).toBeGreaterThanOrEqual(0);
    expect(result.track!.t.at(-1)).toBeLessThan(5);
  });

  it('should recognise a time-lapse and scale distance and time to real time', () => {
    // a frame every 2 seconds: a minute of real time per second of video
    const result = deriveGopro(makeRaw(makeTimeLapse(60, 2)));

    expect(result.timeLapse).toBe(true);
    expect(result.events.airtime).toEqual([]);
    expect(result.events.impacts).toEqual([]);
    // the clock readings are a little off, so the times are too
    expect(Math.abs(result.gpsTime!.start - START)).toBeLessThan(100);
    expect(Math.abs(result.gpsTime!.end - (START + 120_000))).toBeLessThan(300);
    // 5 m/s from the first frame to the last one, 118 seconds later
    expect(Math.abs(result.gps!.distance - 590)).toBeLessThan(3);
    expect(result.gps!.averageSpeed).toBe(5);
  });

  it('should scale a time-lapse of under a second of video too', () => {
    // 21 frames are 0.7 seconds of video and 40 seconds of real time
    const result = deriveGopro(makeRaw(makeTimeLapse(21, 2)));

    expect(result.duration).toBeLessThan(1);
    expect(result.timeLapse).toBe(true);
    expect(Math.abs(result.gps!.distance - 200)).toBeLessThan(1);
    expect(result.gps!.averageSpeed).toBe(5);
    expect(Math.abs(result.gpsTime!.start - START)).toBeLessThan(100);
    expect(Math.abs(result.gpsTime!.end - (START + 42_000))).toBeLessThan(150);
  });

  it('should keep every frame of a time-lapse as a track point', () => {
    // one frame is fast and one is high; averaged with the frames around them, both would disappear
    const timeLapse = makeTimeLapse(45, 2, (frame) => ({
      speed: frame === 20 ? 11 : 5,
      altitude: frame === 30 ? 760 : 700,
    }));
    const result = deriveGopro(makeRaw(timeLapse));

    expect(result.track!.t).toHaveLength(45);
    expect(result.track!.t[1]).toBeCloseTo(FRAME_SECONDS, 2);
    expect(result.gps).toMatchObject({ maxSpeed: 11, maxAltitude: 760, minAltitude: 700 });
    expect(result.track!.distance.at(-1)).toBe(result.gps!.distance);
  });

  it('should measure a time-lapse from the speed while its frames are close together', () => {
    // standing still with a position that jumps 11 m back and forth
    const timeLapse = makeTimeLapse(30, 2, (frame) => ({ speed: 0, latitude: 50.1 + (frame % 2) * 0.0001 }));
    const result = deriveGopro(makeRaw(timeLapse));

    expect(result.gps).toMatchObject({ distance: 0, maxSpeed: 0, averageSpeed: 0 });
  });

  it('should measure a time-lapse between the positions when its frames are far apart', () => {
    // A frame every 10 seconds: the speed at the moment of a frame says little about the time in between.
    // Here the readings say 0 m/s while the position moves 30 m north with each frame.
    const timeLapse = makeTimeLapse(30, 10, (frame) => ({ speed: 0, latitude: 50.1 + (frame * 30) / 111_195 }));
    const result = deriveGopro(makeRaw(timeLapse));

    expect(result.gps!.distance).toBeCloseTo(29 * 30, 0);
    expect(result.gps!.averageSpeed).toBeCloseTo(3, 1);
  });

  it('should average the altitude of a time-lapse over ten real seconds', () => {
    // 20 m up in 30 seconds and down again; averaged over ten seconds of video, the hill would be under 10 m high
    const timeLapse = makeTimeLapse(60, 2, (frame) => ({
      altitude: 700 + Math.max(0, 20 - Math.abs(frame - 15) * (4 / 3)),
    }));
    const result = deriveGopro(makeRaw(timeLapse));

    // the average takes a little off the top, and the last 3 m of a climb are not counted
    expect(result.gps!.ascent).toBeGreaterThan(14);
    expect(result.gps!.ascent).toBeLessThanOrEqual(20);
    expect(result.gps!.descent).toBeCloseTo(result.gps!.ascent, 5);
  });

  it('should not take a clock that falls behind for a time-lapse', () => {
    // as in real videos: the first reading is 1.3 seconds behind, and later one reading repeats the one before it
    const gpsTimes = clockEachSecond(5).map((reading, index) => ({
      ...reading,
      utc: index === 0 ? START - 1300 : index === 2 ? START + 1000 : reading.utc,
    }));
    const result = deriveGopro(makeRaw({ duration: 5, gps: makeGps(5), gpsTimes, accl: makeAccl(5, () => 1) }));

    expect(result.timeLapse).toBe(false);
    expect(result.gpsTime).toEqual({ start: START, end: START + 5000 });
    // 5 m/s from the first track point to the last one
    expect(result.gps!.distance).toBeCloseTo(5 * (result.track!.t.at(-1)! - result.track!.t[0]), 0);
  });

  it('should not take a short clip with little telemetry for a time-lapse', () => {
    // only the first half second of the clip has readings
    const accl = makeAccl(0.5, () => 1);
    expect(deriveGopro(makeRaw({ duration: 1.7, accl })).timeLapse).toBe(false);
  });
});
