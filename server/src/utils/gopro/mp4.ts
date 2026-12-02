import { open } from 'node:fs/promises';

// Just enough of the MP4 container to find the GoPro boxes in moov/udta and the samples of one track.

export interface RandomAccessFile {
  size: number;
  /** Returns fewer bytes than asked only at the end of the file. */
  read(position: number, length: number): Promise<Buffer>;
}

export type Mp4Box = {
  // e.g. "moov/trak/mdia/mdhd"
  path: string;
  // offset of the box header inside the moov buffer
  start: number;
  headerSize: number;
  size: number;
};

export type Mp4Moov = { data: Buffer; boxes: Mp4Box[] };

export type Mp4Sample = {
  // position in the file
  offset: number;
  size: number;
  // seconds on the playback timeline (the edit list is applied)
  time: number;
  duration: number;
};

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'udta']);
const MAX_MOOV_SIZE = 512 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 10_000;
const MAX_SAMPLES = 2_000_000;

export async function withRandomAccessFile<T>(path: string, callback: (file: RandomAccessFile) => Promise<T>) {
  const handle = await open(path, 'r');
  try {
    const { size } = await handle.stat();
    const read = async (position: number, length: number) => {
      const buffer = Buffer.alloc(length);
      let total = 0;
      while (total < length) {
        const { bytesRead } = await handle.read(buffer, total, length - total, position + total);
        if (bytesRead === 0) {
          break;
        }
        total += bytesRead;
      }
      return total === length ? buffer : buffer.subarray(0, total);
    };
    return await callback({ size, read });
  } finally {
    await handle.close();
  }
}

const walkBoxes = (data: Buffer, start: number, end: number, prefix: string, boxes: Mp4Box[]) => {
  let position = start;
  while (position + 8 <= end) {
    let size = data.readUInt32BE(position);
    const type = data.toString('latin1', position + 4, position + 8);
    let headerSize = 8;
    if (size === 1 && position + 16 <= end) {
      size = Number(data.readBigUInt64BE(position + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - position;
    }
    if (size < headerSize || position + size > end) {
      return;
    }
    const path = `${prefix}/${type}`;
    boxes.push({ path, start: position, headerSize, size });
    if (CONTAINERS.has(type)) {
      walkBoxes(data, position + headerSize, position + size, path, boxes);
    }
    position += size;
  }
};

/** Reads the moov box and lists the boxes inside it. Returns null when the file is not a usable MP4. */
export async function readMoov(file: RandomAccessFile): Promise<Mp4Moov | null> {
  let position = 0;
  for (let i = 0; i < MAX_TOP_LEVEL_BOXES && position + 8 <= file.size; i++) {
    const header = await file.read(position, 16);
    if (header.length < 8) {
      return null;
    }
    let size = header.readUInt32BE(0);
    const type = header.toString('latin1', 4, 8);
    let headerSize = 8;
    if (size === 1) {
      if (header.length < 16) {
        return null;
      }
      size = Number(header.readBigUInt64BE(8));
      headerSize = 16;
    } else if (size === 0) {
      size = file.size - position;
    }
    if (size < headerSize || position + size > file.size) {
      return null;
    }
    if (type === 'moov') {
      if (size > MAX_MOOV_SIZE) {
        return null;
      }
      const data = await file.read(position, size);
      if (data.length < size) {
        return null;
      }
      const boxes: Mp4Box[] = [];
      walkBoxes(data, headerSize, data.length, 'moov', boxes);
      return { data, boxes };
    }
    position += size;
  }
  return null;
}

const payloadOf = (moov: Mp4Moov, box: Mp4Box) => moov.data.subarray(box.start + box.headerSize, box.start + box.size);

/** Returns the content of the first box with this path, e.g. "moov/udta/HMMT". */
export function findPayload(moov: Mp4Moov, path: string): Buffer | null {
  const box = moov.boxes.find((box) => box.path === path);
  return box ? payloadOf(moov, box) : null;
}

/** Movie duration in seconds, from mvhd. */
export function getDuration(moov: Mp4Moov): number {
  const mvhd = findPayload(moov, 'moov/mvhd');
  if (!mvhd || mvhd.length < 32) {
    return 0;
  }
  const [timescale, duration] =
    mvhd[0] === 1
      ? [mvhd.readUInt32BE(20), Number(mvhd.readBigUInt64BE(24))]
      : [mvhd.readUInt32BE(12), mvhd.readUInt32BE(16)];
  return timescale ? duration / timescale : 0;
}

const getMovieTimescale = (moov: Mp4Moov) => {
  const mvhd = findPayload(moov, 'moov/mvhd');
  if (!mvhd || mvhd.length < 24) {
    return 0;
  }
  return mvhd.readUInt32BE(mvhd[0] === 1 ? 20 : 12);
};

// How far the track's own timeline is shifted against the playback timeline.
// A trimmed file keeps telemetry from before the first shown frame and skips it with an edit list.
const getEditShift = (elst: Buffer | null, mediaTimescale: number, movieTimescale: number) => {
  if (!elst || elst.length < 8) {
    return 0;
  }
  const isLong = elst[0] === 1;
  const count = elst.readUInt32BE(4);
  let delay = 0;
  for (let i = 0; i < count; i++) {
    const offset = 8 + i * (isLong ? 20 : 12);
    const segmentDuration = isLong ? Number(elst.readBigUInt64BE(offset)) : elst.readUInt32BE(offset);
    const mediaTime = isLong ? Number(elst.readBigInt64BE(offset + 8)) : elst.readInt32BE(offset + 4);
    if (mediaTime < 0) {
      // an empty edit: playback of this track starts later
      delay += movieTimescale ? segmentDuration / movieTimescale : 0;
      continue;
    }
    return delay - mediaTime / mediaTimescale;
  }
  return delay;
};

/**
Lists the samples of the first track whose sample format is `format` (e.g. "gpmd").
Returns null when there is no such track or its tables are damaged.
*/
export function getTrackSamples(moov: Mp4Moov, format: string): Mp4Sample[] | null {
  for (const trak of moov.boxes) {
    if (trak.path !== 'moov/trak') {
      continue;
    }
    const inTrack = (suffix: string) => {
      const box = moov.boxes.find(
        (box) => box.path === `moov/trak/${suffix}` && box.start > trak.start && box.start < trak.start + trak.size,
      );
      return box ? payloadOf(moov, box) : null;
    };

    const stsd = inTrack('mdia/minf/stbl/stsd');
    if (!stsd || stsd.length < 16 || stsd.toString('latin1', 12, 16) !== format) {
      continue;
    }

    try {
      return readSampleTable({
        mdhd: inTrack('mdia/mdhd'),
        stsz: inTrack('mdia/minf/stbl/stsz'),
        stsc: inTrack('mdia/minf/stbl/stsc'),
        stts: inTrack('mdia/minf/stbl/stts'),
        stco: inTrack('mdia/minf/stbl/stco'),
        co64: inTrack('mdia/minf/stbl/co64'),
        elst: inTrack('edts/elst'),
        movieTimescale: getMovieTimescale(moov),
      });
    } catch {
      // a table is shorter than its own counts say
      return null;
    }
  }
  return null;
}

type SampleTables = {
  mdhd: Buffer | null;
  stsz: Buffer | null;
  stsc: Buffer | null;
  stts: Buffer | null;
  stco: Buffer | null;
  co64: Buffer | null;
  elst: Buffer | null;
  movieTimescale: number;
};

const readSampleTable = ({ mdhd, stsz, stsc, stts, stco, co64, elst, movieTimescale }: SampleTables) => {
  if (!mdhd || !stsz || !stsc || !stts || !(stco || co64)) {
    return null;
  }

  const timescale = mdhd.readUInt32BE(mdhd[0] === 1 ? 20 : 12);
  const uniformSize = stsz.readUInt32BE(4);
  const count = stsz.readUInt32BE(8);
  if (!timescale || count > MAX_SAMPLES) {
    return null;
  }
  const sizeOf = (index: number) => uniformSize || stsz.readUInt32BE(12 + index * 4);

  const chunkCount = (stco ?? co64)!.readUInt32BE(4);
  const chunkOffset = (index: number) =>
    stco ? stco.readUInt32BE(8 + index * 4) : Number(co64!.readBigUInt64BE(8 + index * 8));

  // stsc: runs of chunks that hold the same number of samples
  const runCount = stsc.readUInt32BE(4);
  const firstChunkOf = (run: number) => stsc.readUInt32BE(8 + run * 12);
  const samplesPerChunkOf = (run: number) => stsc.readUInt32BE(12 + run * 12);
  if (runCount === 0) {
    return null;
  }

  const samples: Mp4Sample[] = [];
  let run = 0;
  for (let chunk = 1; chunk <= chunkCount && samples.length < count; chunk++) {
    while (run + 1 < runCount && firstChunkOf(run + 1) <= chunk) {
      run++;
    }
    let offset = chunkOffset(chunk - 1);
    const samplesPerChunk = samplesPerChunkOf(run);
    for (let i = 0; i < samplesPerChunk && samples.length < count; i++) {
      const size = sizeOf(samples.length);
      samples.push({ offset, size, time: 0, duration: 0 });
      offset += size;
    }
  }

  const shift = getEditShift(elst, timescale, movieTimescale);
  const entryCount = stts.readUInt32BE(4);
  let index = 0;
  let ticks = 0;
  for (let entry = 0; entry < entryCount && index < samples.length; entry++) {
    const sampleCount = stts.readUInt32BE(8 + entry * 8);
    const delta = stts.readUInt32BE(12 + entry * 8);
    for (let i = 0; i < sampleCount && index < samples.length; i++) {
      samples[index].time = ticks / timescale + shift;
      samples[index].duration = delta / timescale;
      ticks += delta;
      index++;
    }
  }

  // samples without a time entry cannot be placed on the timeline
  return samples.slice(0, index);
};
