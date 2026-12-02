// GPMF (GoPro Metadata Format) is a stream of KLV items:
// 4-byte key, 1-byte type, 1-byte sample size, 2-byte repeat count, then the data padded to 4 bytes.

export type GpmfItem = {
  key: string;
  // ASCII code of the type character; 0 means the data is a nested KLV stream
  type: number;
  size: number;
  repeat: number;
  data: Buffer;
};

type FieldReader = { width: number; read: (data: Buffer, offset: number) => number };

const TWO_POW_16 = 65_536;
const TWO_POW_32 = 4_294_967_296;

const FIELD_READERS: Record<string, FieldReader> = {
  b: { width: 1, read: (data, offset) => data.readInt8(offset) },
  B: { width: 1, read: (data, offset) => data.readUInt8(offset) },
  s: { width: 2, read: (data, offset) => data.readInt16BE(offset) },
  S: { width: 2, read: (data, offset) => data.readUInt16BE(offset) },
  l: { width: 4, read: (data, offset) => data.readInt32BE(offset) },
  L: { width: 4, read: (data, offset) => data.readUInt32BE(offset) },
  f: { width: 4, read: (data, offset) => data.readFloatBE(offset) },
  d: { width: 8, read: (data, offset) => data.readDoubleBE(offset) },
  j: { width: 8, read: (data, offset) => Number(data.readBigInt64BE(offset)) },
  J: { width: 8, read: (data, offset) => Number(data.readBigUInt64BE(offset)) },
  // fixed point Q15.16 and Q31.32
  q: { width: 4, read: (data, offset) => data.readInt32BE(offset) / TWO_POW_16 },
  Q: { width: 8, read: (data, offset) => Number(data.readBigInt64BE(offset)) / TWO_POW_32 },
};

const TYPE_NESTED = 0;
const TYPE_COMPLEX = '?'.codePointAt(0)!;
const TYPE_CHAR = 'c'.codePointAt(0)!;
const TYPE_FOURCC = 'F'.codePointAt(0)!;
const TYPE_UTC = 'U'.codePointAt(0)!;

export const isGpmfNested = (item: GpmfItem) => item.type === TYPE_NESTED;

/** Iterates over the items of one level. Stops at the zero terminator or at the first truncated item. */
export function* gpmfItems(buffer: Buffer): Generator<GpmfItem> {
  let position = 0;
  while (position + 8 <= buffer.length) {
    const key = buffer.toString('latin1', position, position + 4);
    if (key === '\0\0\0\0') {
      return;
    }
    const type = buffer[position + 4];
    const size = buffer[position + 5];
    const repeat = buffer.readUInt16BE(position + 6);
    const length = size * repeat;
    if (position + 8 + length > buffer.length) {
      return;
    }
    yield { key, type, size, repeat, data: buffer.subarray(position + 8, position + 8 + length) };
    position += 8 + Math.ceil(length / 4) * 4;
  }
}

/** Finds every item with one of the given keys, searching nested levels too. */
export function* gpmfFind(buffer: Buffer, keys: string[], maxDepth = 6): Generator<GpmfItem> {
  for (const item of gpmfItems(buffer)) {
    if (keys.includes(item.key)) {
      yield item;
    } else if (isGpmfNested(item) && maxDepth > 0) {
      yield* gpmfFind(item.data, keys, maxDepth - 1);
    }
  }
}

/**
Decodes a numeric item into one row of numbers per sample.
`complexType` is the content of the preceding TYPE item and is needed when the item type is '?'.
Returns null when the type is not numeric or the layout is not understood.
*/
export function gpmfNumbers(item: GpmfItem, complexType = ''): number[][] | null {
  const readers: FieldReader[] = [];
  if (item.type === TYPE_COMPLEX) {
    for (const character of complexType) {
      const reader = FIELD_READERS[character];
      if (!reader) {
        return null;
      }
      readers.push(reader);
    }
  } else {
    const reader = FIELD_READERS[String.fromCodePoint(item.type)];
    if (!reader) {
      return null;
    }
    for (let i = 0; i < Math.floor(item.size / reader.width); i++) {
      readers.push(reader);
    }
  }

  const width = readers.reduce((total, reader) => total + reader.width, 0);
  if (width === 0 || width > item.size) {
    return null;
  }

  const rows: number[][] = [];
  for (let i = 0; i < item.repeat; i++) {
    let offset = i * item.size;
    const row: number[] = [];
    for (const reader of readers) {
      row.push(reader.read(item.data, offset));
      offset += reader.width;
    }
    rows.push(row);
  }
  return rows;
}

/** Decodes a text item ('c', 'F' or 'U'), without the trailing zero padding. */
export function gpmfString(item: GpmfItem): string | null {
  if (item.type !== TYPE_CHAR && item.type !== TYPE_FOURCC && item.type !== TYPE_UTC) {
    return null;
  }
  return item.data.toString('latin1').replace(/\0+$/, '').trim();
}

/** Decodes any leaf item into a plain value: text, one number, or a flat list of numbers. */
export function gpmfValue(item: GpmfItem): string | number | number[] | null {
  const text = gpmfString(item);
  if (text !== null) {
    return text;
  }
  const rows = gpmfNumbers(item);
  if (!rows) {
    return null;
  }
  const values = rows.flat();
  return values.length === 1 ? values[0] : values;
}

/** Parses a GPSU value, "yymmddhhmmss.sss" in UTC, into epoch milliseconds. */
export function parseGpsUtc(text: string): number | null {
  const match = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.(\d{3})/.exec(text);
  if (!match) {
    return null;
  }
  const [year, month, day, hour, minute, second, millisecond] = match.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return Date.UTC(2000 + year, month - 1, day, hour, minute, second, millisecond);
}
