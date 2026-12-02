import { describe, expect, it } from 'vitest';
import { deriveGopro, mergeHilights, usableGpsPoints } from 'src/utils/gopro/derive.js';
import { GoproGpsPoint, GoproRaw, GoproSample } from 'src/utils/gopro/reader.js';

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

/** Accelerometer readings; `g` gives the size of the acceleration at time t. */
const makeAccl = (seconds: number, g: (t: number) => number, rate = 200, from = 0): GoproSample[] => {
  const samples: GoproSample[] = [];
  for (let index = Math.round(from * rate); index < seconds * rate; index++) {
    const t = index / rate;
    samples.push({ t, v: [0, 0, g(t) * GRAVITY] });
  }
  return samples;
};

const clockEachSecond = (seconds: number, scale = 1) =>
  Array.from({ length: seconds }, (_, t) => ({ t, utc: START + t * scale * 1000, fix: 3 }));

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
});

describe('deriveGopro', () => {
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
    const result = deriveGopro(makeRaw({ duration: 15, accl, gps, gpsTimes: clockEachSecond(15) }));

    expect(result.events.impacts).toHaveLength(1);
    expect(result.events.crashes).toEqual([]);
  });

  it('should not call an impact while standing still a crash', () => {
    const accl = makeAccl(15, (t) => (t >= 5 && t < 5.1 ? 8 : 1));
    const gps = makeGps(15, () => ({ speed: 0.3 }));
    const result = deriveGopro(makeRaw({ duration: 15, accl, gps, gpsTimes: clockEachSecond(15) }));
    expect(result.events.crashes).toEqual([]);
  });

  it('should pick the loudest moments, at least four seconds apart', () => {
    const audioLevel: GoproSample[] = [];
    for (let index = 0; index < 300; index++) {
      const t = index / 10;
      const peaks: Record<number, number> = { 30: -2, 45: -3, 100: -4, 160: -5, 220: -6, 280: -7 };
      audioLevel.push({ t, v: [-30, peaks[index] ?? -20] });
    }

    const result = deriveGopro(makeRaw({ duration: 30, audioLevel }));

    // 4.5 s is within four seconds of the louder 3.0 s
    expect(result.events.loud).toEqual([
      { t: 3, db: -2 },
      { t: 10, db: -4 },
      { t: 16, db: -5 },
      { t: 22, db: -6 },
      { t: 28, db: -7 },
    ]);
    expect(result.stats.audioPeak).toBe(-2);
    expect(result.series!.audioPeak[3]).toBe(-2);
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
    const accl = makeAccl(6, (t) => ((t >= -0.6 && t < -0.5) || (t >= 5.2 && t < 5.3) ? 8 : 1), 200, -1);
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
    // one accelerometer reading per frame, and a minute of real time per second of video
    const accl = makeAccl(2, (t) => (t >= 1 && t < 1.2 ? 8 : 0.1), 30);
    const gps = makeGps(2);
    const gpsTimes = clockEachSecond(2, 60);

    const result = deriveGopro(makeRaw({ duration: 2, accl, gps, gpsTimes }));

    expect(result.timeLapse).toBe(true);
    expect(result.events.airtime).toEqual([]);
    expect(result.events.impacts).toEqual([]);
    expect(result.gpsTime).toEqual({ start: START, end: START + 120_000 });
    // 5 m/s for most of two minutes
    expect(result.gps!.distance).toBeGreaterThan(400);
    expect(result.gps!.distance).toBeLessThanOrEqual(600);
    expect(result.gps!.averageSpeed).toBe(5);
  });

  it('should not take a short clip with little telemetry for a time-lapse', () => {
    // only the first half second of the clip has readings
    const accl = makeAccl(0.5, () => 1);
    expect(deriveGopro(makeRaw({ duration: 1.7, accl })).timeLapse).toBe(false);
  });
});
