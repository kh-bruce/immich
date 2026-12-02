import { describe, expect, it } from 'vitest';
import { RandomAccessFile } from 'src/utils/gopro/mp4.js';
import { readGopro } from 'src/utils/gopro/reader.js';

const uint32 = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) {
    buffer.writeUInt32BE(value, index * 4);
  }
  return buffer;
};
const int32 = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) {
    buffer.writeInt32BE(value, index * 4);
  }
  return buffer;
};
const int16 = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 2);
  for (const [index, value] of values.entries()) {
    buffer.writeInt16BE(value, index * 2);
  }
  return buffer;
};
const float = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) {
    buffer.writeFloatBE(value, index * 4);
  }
  return buffer;
};

const klv = (key: string, type: string | 0, size: number, data: Buffer) => {
  const header = Buffer.alloc(8);
  header.write(key, 0, 'latin1');
  header[4] = type === 0 ? 0 : type.codePointAt(0)!;
  header[5] = size;
  header.writeUInt16BE(data.length / size, 6);
  return Buffer.concat([header, data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
};
const nested = (key: string, ...items: Buffer[]) => klv(key, 0, 1, Buffer.concat(items));
const text = (key: string, value: string) => klv(key, 'c', 1, Buffer.from(value, 'latin1'));

const box = (type: string, ...content: Buffer[]) => {
  const body = Buffer.concat(content);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + body.length, 0);
  header.write(type, 4, 'latin1');
  return Buffer.concat([header, body]);
};

const MOVIE_TIMESCALE = 1000;
const MEDIA_TIMESCALE = 1000;

type Options = {
  payloads?: Buffer[];
  udta?: Buffer[];
  // [segment duration, media time] pairs for the telemetry track
  edits?: [number, number][];
  samplesPerChunk?: number;
  durationMs?: number;
};

const makeFile = ({
  payloads,
  udta = [],
  edits,
  samplesPerChunk = 1,
  durationMs = 2000,
}: Options): RandomAccessFile => {
  const ftyp = box('ftyp', Buffer.from('mp42'), uint32(0));
  const mdat = box('mdat', ...(payloads ?? []));
  const content: Buffer[] = [
    box('mvhd', uint32(0, 0, 0, MOVIE_TIMESCALE, durationMs), Buffer.alloc(80)),
    box('udta', ...udta),
  ];

  if (payloads) {
    const offsets: number[] = [];
    let offset = ftyp.length + 8;
    for (const [index, payload] of payloads.entries()) {
      if (index % samplesPerChunk === 0) {
        offsets.push(offset);
      }
      offset += payload.length;
    }
    const elst = edits
      ? [
          box(
            'edts',
            box(
              'elst',
              uint32(0, edits.length),
              ...edits.map(([duration, mediaTime]) =>
                Buffer.concat([uint32(duration), int32(mediaTime), uint32(0x1_00_00)]),
              ),
            ),
          ),
        ]
      : [];
    content.push(
      box(
        'trak',
        ...elst,
        box(
          'mdia',
          box('mdhd', uint32(0, 0, 0, MEDIA_TIMESCALE, durationMs, 0)),
          box(
            'minf',
            box(
              'stbl',
              box('stsd', uint32(0, 1, 16), Buffer.from('gpmd'), uint32(0, 1)),
              box('stts', uint32(0, 1, payloads.length, 1000)),
              box('stsc', uint32(0, 1, 1, samplesPerChunk, 1)),
              box('stsz', uint32(0, 0, payloads.length, ...payloads.map((payload) => payload.length))),
              box('stco', uint32(0, offsets.length, ...offsets)),
            ),
          ),
        ),
      ),
    );
  }

  const data = Buffer.concat([ftyp, mdat, box('moov', ...content)]);
  return { size: data.length, read: (position, length) => Promise.resolve(data.subarray(position, position + length)) };
};

const gps5Stream = (fix: number, utc: string, ...rows: number[][]) =>
  nested(
    'STRM',
    klv('GPSF', 'L', 4, uint32(fix)),
    klv('GPSU', 'U', 16, Buffer.from(utc, 'latin1')),
    klv('GPSP', 'S', 2, int16(150)),
    klv('SCAL', 'l', 4, int32(10_000_000, 10_000_000, 1000, 1000, 100)),
    klv('GPS5', 'l', 20, int32(...rows.flat())),
  );

describe('readGopro', () => {
  it('should return null for a file that is not an MP4', async () => {
    const data = Buffer.from('not a video at all, just some text');
    const file = {
      size: data.length,
      read: (position: number, length: number) => Promise.resolve(data.subarray(position, position + length)),
    };
    await expect(readGopro(file)).resolves.toBeNull();
  });

  it('should return null for a video without GoPro data', async () => {
    await expect(readGopro(makeFile({}))).resolves.toBeNull();
  });

  it('should read the HiLights, settings and media ID from udta', async () => {
    const hlmt = Buffer.concat([
      uint32(37_671, 37_000, 38_000),
      int32(501_089_228, -1_229_550_574),
      float(762.5),
      Buffer.from('MANL'),
      float(1, 0.5),
    ]);
    const file = makeFile({
      durationMs: 102_200,
      udta: [
        box('HMMT', uint32(2, 33_933, 56_783, 0, 0)),
        box('MUID', Buffer.from('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff', 'hex')),
        box(
          'GPMF',
          nested(
            'DEVC',
            text('DVNM', 'Global Settings'),
            text('MINF', 'HERO9 Black\0\0'),
            text('CASN', 'C3440000000000'),
            klv('PIMX', 'L', 4, uint32(1600)),
            klv('VERS', 'B', 1, Buffer.from([8, 1, 2])),
          ),
          nested('DEVC', text('DVNM', 'Highlights'), nested('STRM', klv('HLMT', '?', 36, hlmt))),
        ),
      ],
    });

    const result = await readGopro(file);

    expect(result).toMatchObject({
      duration: 102.2,
      muid: '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff',
      settings: { DVNM: 'Global Settings', MINF: 'HERO9 Black', CASN: 'C3440000000000', PIMX: 1600, VERS: [8, 1, 2] },
      telemetryPayloads: 0,
      gps: [],
    });
    expect(result!.hilights.hmmt).toEqual([33_933, 56_783]);
    expect(result!.hilights.hlmt).toEqual([
      {
        time: 37_671,
        in: 37_000,
        out: 38_000,
        latitude: 50.1089228,
        longitude: -122.9550574,
        altitude: 762.5,
        type: 'MANL',
        confidence: 1,
        score: 0.5,
      },
    ]);
  });

  it('should read GPS points and spread them over the second they cover', async () => {
    const first = nested(
      'DEVC',
      gps5Stream(
        3,
        '250715011530.000',
        [501_089_228, -1_229_550_574, 762_367, 1640, 240],
        [501_089_226, -1_229_550_570, 762_100, 2000, 300],
      ),
    );
    const second = nested('DEVC', gps5Stream(0, '250715011531.000', [501_089_220, -1_229_550_560, 761_000, 3000, 400]));

    const result = await readGopro(makeFile({ payloads: [first, second], samplesPerChunk: 2 }));

    expect(result!.telemetryPayloads).toBe(2);
    expect(result!.gps).toEqual([
      {
        t: 0,
        latitude: 50.1089228,
        longitude: -122.9550574,
        altitude: 762.367,
        speed: 1.64,
        speed3d: 2.4,
        fix: 3,
        dop: 1.5,
      },
      {
        t: 0.5,
        latitude: 50.1089226,
        longitude: -122.955057,
        altitude: 762.1,
        speed: 2,
        speed3d: 3,
        fix: 3,
        dop: 1.5,
      },
      { t: 1, latitude: 50.108922, longitude: -122.955056, altitude: 761, speed: 3, speed3d: 4, fix: 0, dop: 1.5 },
    ]);
    expect(result!.gpsTimes).toEqual([
      { t: 0, utc: Date.UTC(2025, 6, 15, 1, 15, 30), fix: 3 },
      { t: 1, utc: Date.UTC(2025, 6, 15, 1, 15, 31), fix: 0 },
    ]);
  });

  it('should read the sensor streams', async () => {
    const payload = nested(
      'DEVC',
      nested('STRM', klv('SCAL', 's', 2, int16(100)), klv('ACCL', 's', 6, int16(981, 0, -490, 0, 981, 0))),
      nested('STRM', klv('SCAL', 's', 2, int16(1000)), klv('GRAV', 's', 6, int16(0, 1000, 0))),
      nested('STRM', klv('AALP', 'b', 2, Buffer.from([256 - 29, 256 - 20]))),
      nested('STRM', klv('WNDM', 'B', 2, Buffer.from([1, 85]))),
      nested('STRM', klv('MWET', 'B', 3, Buffer.from([0, 1, 50]))),
    );

    const result = await readGopro(makeFile({ payloads: [payload] }));

    expect(result!.accl).toEqual([
      { t: 0, v: [9.81, 0, -4.9] },
      { t: 0.5, v: [0, 9.81, 0] },
    ]);
    expect(result!.gravity).toEqual([{ t: 0, v: [0, 1, 0] }]);
    expect(result!.audioLevel).toEqual([{ t: 0, v: [-29, -20] }]);
    expect(result!.wind).toEqual([{ t: 0, v: [1, 85] }]);
    expect(result!.micWet).toEqual([{ t: 0, v: [0, 1, 50] }]);
  });

  it('should prefer GPS9 and take the time from each point', async () => {
    const days = 9327;
    const gps9 = Buffer.concat([
      int32(501_089_228, -1_229_550_574, 762_367, 1640, 240, days, 4_530_250),
      int16(150, 3),
    ]);
    const payload = nested(
      'DEVC',
      gps5Stream(3, '250715011530.000', [1, 2, 3, 4, 5]),
      nested(
        'STRM',
        klv('TYPE', 'c', 1, Buffer.from('lllllllSS')),
        klv('SCAL', 'l', 4, int32(10_000_000, 10_000_000, 1000, 1000, 100, 1, 1000, 100, 1)),
        klv('GPS9', '?', 32, gps9),
      ),
    );

    const result = await readGopro(makeFile({ payloads: [payload] }));

    expect(result!.gps).toEqual([
      {
        t: 0,
        latitude: 50.1089228,
        longitude: -122.9550574,
        altitude: 762.367,
        speed: 1.64,
        speed3d: 2.4,
        fix: 3,
        dop: 1.5,
      },
    ]);
    expect(result!.gpsTimes).toEqual([{ t: 0, utc: Date.UTC(2000, 0, 1) + days * 86_400_000 + 4_530_250, fix: 3 }]);
  });

  it('should place telemetry on the playback timeline of a trimmed file', async () => {
    const payloads = [0, 1, 2].map((index) =>
      nested('DEVC', nested('STRM', klv('AALP', 'b', 2, Buffer.from([index, index])))),
    );

    // playback starts 1.5 s into the telemetry track
    const result = await readGopro(makeFile({ payloads, edits: [[1500, 1500]] }));

    expect(result!.audioLevel.map((sample) => sample.t)).toEqual([-1.5, -0.5, 0.5]);
  });

  it('should skip a payload that cannot be read in full', async () => {
    const payloads = [1, 2].map((value) =>
      nested('DEVC', nested('STRM', klv('AALP', 'b', 2, Buffer.from([value, value])))),
    );
    const file = makeFile({ payloads });
    // the first payload starts right after the ftyp box and the mdat header
    const firstPayload = 16 + 8;
    const read = async (position: number, length: number) =>
      position === firstPayload ? Buffer.alloc(0) : await file.read(position, length);

    const result = await readGopro({ size: file.size, read });

    expect(result!.telemetryPayloads).toBe(1);
    expect(result!.audioLevel).toEqual([{ t: 1, v: [2, 2] }]);
  });
});
