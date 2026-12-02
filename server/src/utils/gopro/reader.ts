import {
  gpmfFind,
  gpmfItems,
  gpmfNumbers,
  gpmfString,
  gpmfValue,
  isGpmfNested,
  parseGpsUtc,
} from 'src/utils/gopro/gpmf.js';
import {
  Mp4Sample,
  RandomAccessFile,
  findPayload,
  getDuration,
  getTrackSamples,
  readMoov,
  withRandomAccessFile,
} from 'src/utils/gopro/mp4.js';

/** One reading of a sensor: `t` is seconds from the start of the video. */
export type GoproSample = { t: number; v: number[] };

export type GoproGpsPoint = {
  // seconds from the start of the video
  t: number;
  latitude: number;
  longitude: number;
  // metres
  altitude: number;
  // ground speed, m/s
  speed: number;
  // m/s
  speed3d: number;
  // 0 = no fix, 2 = 2D, 3 = 3D
  fix: number;
  // dilution of precision, lower is better
  dop: number;
};

/** A HiLight from the HLMT list in udta/GPMF. Times are milliseconds from the start of the video. */
export type GoproHlmt = {
  time: number;
  in: number;
  out: number;
  // the position is 0 in every file seen so far, so its 1e7 scale is an assumption
  latitude: number;
  longitude: number;
  altitude: number;
  // e.g. "MANL" for a manual HiLight
  type: string;
  confidence: number;
  score: number;
};

export type GoproRaw = {
  // seconds
  duration: number;
  // 32-byte media ID as hex
  muid: string | null;
  // the camera's "Global Settings", by GPMF key (MINF = model, CASN = serial, FMWR = firmware, ...)
  settings: Record<string, string | number | number[]>;
  hilights: {
    // moov/udta/HMMT, milliseconds from the start of the video
    hmmt: number[];
    hlmt: GoproHlmt[];
  };
  // number of telemetry payloads read from the gpmd track (about one per second)
  telemetryPayloads: number;
  gps: GoproGpsPoint[];
  // GPS clock readings: `utc` is epoch milliseconds at video time `t`, `fix` as in the GPS points
  gpsTimes: { t: number; utc: number; fix: number }[];
  // accelerometer, m/s² on three axes
  accl: GoproSample[];
  // gravity direction, unit vector
  gravity: GoproSample[];
  // audio level in dBFS: [rms, peak]
  audioLevel: GoproSample[];
  // wind processing: [enabled, meter 0-100]
  wind: GoproSample[];
  // microphone wet: [wet, all mics, confidence]
  micWet: GoproSample[];
};

const MAX_PAYLOAD_SIZE = 16 * 1024 * 1024;
const HLMT_RECORD_SIZE = 36;
const GPS_EPOCH = Date.UTC(2000, 0, 1);
const DAY_MS = 86_400_000;

const SENSOR_KEYS = { ACCL: 'accl', GRAV: 'gravity', AALP: 'audioLevel', WNDM: 'wind', MWET: 'micWet' } as const;
const isSensorKey = (key: string): key is keyof typeof SENSOR_KEYS => key in SENSOR_KEYS;

type TelemetryTarget = Pick<GoproRaw, 'accl' | 'gravity' | 'audioLevel' | 'wind' | 'micWet'> & {
  gps5: GoproGpsPoint[];
  gps9: GoproGpsPoint[];
  gps5Times: GoproRaw['gpsTimes'];
  gps9Times: GoproRaw['gpsTimes'];
};

const applyScale = (row: number[], scale: number[] | null) => {
  if (!scale || scale.length === 0) {
    return row;
  }
  return row.map((value, index) => {
    const divisor = scale.length === row.length ? scale[index] : scale[0];
    return divisor ? value / divisor : value;
  });
};

const readHmmt = (hmmt: Buffer | null) => {
  if (!hmmt || hmmt.length < 4) {
    return [];
  }
  const count = Math.min(hmmt.readUInt32BE(0), Math.floor((hmmt.length - 4) / 4));
  const times: number[] = [];
  for (let i = 0; i < count; i++) {
    times.push(hmmt.readUInt32BE(4 + i * 4));
  }
  return times;
};

const readHlmt = (gpmf: Buffer | null) => {
  const records: GoproHlmt[] = [];
  if (!gpmf) {
    return records;
  }
  for (const item of gpmfFind(gpmf, ['HLMT'])) {
    if (item.size !== HLMT_RECORD_SIZE) {
      continue;
    }
    for (let i = 0; i < item.repeat; i++) {
      const offset = i * HLMT_RECORD_SIZE;
      records.push({
        time: item.data.readUInt32BE(offset),
        in: item.data.readUInt32BE(offset + 4),
        out: item.data.readUInt32BE(offset + 8),
        latitude: item.data.readInt32BE(offset + 12) / 1e7,
        longitude: item.data.readInt32BE(offset + 16) / 1e7,
        altitude: item.data.readFloatBE(offset + 20),
        type: item.data
          .toString('latin1', offset + 24, offset + 28)
          .replaceAll('\0', '')
          .trim(),
        confidence: item.data.readFloatBE(offset + 28),
        score: item.data.readFloatBE(offset + 32),
      });
    }
  }
  return records;
};

const readSettings = (gpmf: Buffer | null) => {
  const settings: GoproRaw['settings'] = {};
  if (!gpmf) {
    return settings;
  }
  for (const device of gpmfItems(gpmf)) {
    if (device.key !== 'DEVC' || !isGpmfNested(device)) {
      continue;
    }
    for (const item of gpmfItems(device.data)) {
      if (isGpmfNested(item) || item.key in settings) {
        continue;
      }
      const value = gpmfValue(item);
      if (value !== null) {
        settings[item.key] = value;
      }
    }
  }
  return settings;
};

const readStream = (stream: Buffer, sample: Mp4Sample, target: TelemetryTarget) => {
  // items before the data item describe it and apply to the rest of this stream
  let scale: number[] | null = null;
  let complexType: string | undefined;
  let fix = 0;
  let dop = 0;
  let utc: number | null = null;

  const timeOf = (index: number, count: number) => sample.time + (index * sample.duration) / count;

  for (const item of gpmfItems(stream)) {
    switch (item.key) {
      case 'SCAL': {
        scale = gpmfNumbers(item)?.map((row) => row[0]) ?? null;
        break;
      }
      case 'TYPE': {
        complexType = gpmfString(item) ?? undefined;
        break;
      }
      case 'GPSF': {
        fix = gpmfNumbers(item)?.[0]?.[0] ?? 0;
        break;
      }
      case 'GPSP': {
        dop = (gpmfNumbers(item)?.[0]?.[0] ?? 0) / 100;
        break;
      }
      case 'GPSU': {
        utc = parseGpsUtc(gpmfString(item) ?? '');
        break;
      }
      case 'GPS5': {
        if (utc !== null) {
          target.gps5Times.push({ t: sample.time, utc, fix });
        }
        const rows = gpmfNumbers(item) ?? [];
        for (const [index, row] of rows.entries()) {
          if (row.length < 5) {
            continue;
          }
          const [latitude, longitude, altitude, speed, speed3d] = applyScale(row, scale);
          target.gps5.push({ t: timeOf(index, rows.length), latitude, longitude, altitude, speed, speed3d, fix, dop });
        }
        break;
      }
      case 'GPS9': {
        // lat, lon, altitude, 2D speed, 3D speed, days since 2000, seconds since midnight, DOP, fix
        const rows = gpmfNumbers(item, complexType) ?? [];
        for (const [index, row] of rows.entries()) {
          if (row.length < 9) {
            continue;
          }
          const [latitude, longitude, altitude, speed, speed3d, days, seconds, dop, fix] = applyScale(row, scale);
          const t = timeOf(index, rows.length);
          target.gps9.push({ t, latitude, longitude, altitude, speed, speed3d, fix, dop });
          if (index === 0) {
            target.gps9Times.push({ t, utc: GPS_EPOCH + days * DAY_MS + Math.round(seconds * 1000), fix });
          }
        }
        break;
      }
      default: {
        if (isSensorKey(item.key)) {
          const rows = gpmfNumbers(item, complexType) ?? [];
          const samples = target[SENSOR_KEYS[item.key]];
          for (const [index, row] of rows.entries()) {
            samples.push({ t: timeOf(index, rows.length), v: applyScale(row, scale) });
          }
        }
      }
    }
  }
};

const readPayload = (payload: Buffer, sample: Mp4Sample, target: TelemetryTarget) => {
  for (const device of gpmfItems(payload)) {
    if (device.key !== 'DEVC' || !isGpmfNested(device)) {
      continue;
    }
    for (const stream of gpmfItems(device.data)) {
      if (stream.key === 'STRM' && isGpmfNested(stream)) {
        readStream(stream.data, sample, target);
      }
    }
  }
};

/**
Reads the GoPro data of a video: HiLights, camera settings, the GPS points and the sensor streams.
Only reads the file. Returns null when the file has no GoPro data.
*/
export async function readGopro(file: RandomAccessFile): Promise<GoproRaw | null> {
  const moov = await readMoov(file);
  if (!moov) {
    return null;
  }

  const gpmf = findPayload(moov, 'moov/udta/GPMF');
  const hmmt = readHmmt(findPayload(moov, 'moov/udta/HMMT'));
  const samples = getTrackSamples(moov, 'gpmd');
  if (!gpmf && !samples && hmmt.length === 0) {
    return null;
  }

  const target: TelemetryTarget = {
    gps5: [],
    gps9: [],
    gps5Times: [],
    gps9Times: [],
    accl: [],
    gravity: [],
    audioLevel: [],
    wind: [],
    micWet: [],
  };
  let telemetryPayloads = 0;
  for (const sample of samples ?? []) {
    if (sample.size === 0 || sample.size > MAX_PAYLOAD_SIZE) {
      continue;
    }
    const payload = await file.read(sample.offset, sample.size);
    if (payload.length < sample.size) {
      continue;
    }
    readPayload(payload, sample, target);
    telemetryPayloads++;
  }

  // newer cameras write both GPS5 and GPS9 for the same fixes; GPS9 has a time and fix per point
  const { gps5, gps9, gps5Times, gps9Times, ...sensors } = target;
  const useGps9 = gps9.length > 0;

  return {
    duration: getDuration(moov),
    muid: findPayload(moov, 'moov/udta/MUID')?.toString('hex') ?? null,
    settings: readSettings(gpmf),
    hilights: { hmmt, hlmt: readHlmt(gpmf) },
    telemetryPayloads,
    gps: useGps9 ? gps9 : gps5,
    gpsTimes: useGps9 ? gps9Times : gps5Times,
    ...sensors,
  };
}

export const readGoproFile = (path: string) => withRandomAccessFile(path, readGopro);
