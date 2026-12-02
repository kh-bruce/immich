import { describe, expect, it } from 'vitest';
import { gpmfFind, gpmfItems, gpmfNumbers, gpmfString, gpmfValue, parseGpsUtc } from 'src/utils/gopro/gpmf.js';

const klv = (key: string, type: string | 0, size: number, data: Buffer) => {
  const header = Buffer.alloc(8);
  header.write(key, 0, 'latin1');
  header[4] = type === 0 ? 0 : type.codePointAt(0)!;
  header[5] = size;
  header.writeUInt16BE(data.length / size, 6);
  return Buffer.concat([header, data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
};
const nested = (key: string, ...items: Buffer[]) => klv(key, 0, 1, Buffer.concat(items));
const int16 = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 2);
  for (const [index, value] of values.entries()) {
    buffer.writeInt16BE(value, index * 2);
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

describe('gpmf', () => {
  describe('gpmfItems', () => {
    it('should skip the padding between items', () => {
      const buffer = Buffer.concat([
        klv('AAAA', 'B', 1, Buffer.from([1, 2, 3])),
        klv('BBBB', 'B', 1, Buffer.from([4])),
      ]);
      const items = [...gpmfItems(buffer)];
      expect(items.map((item) => item.key)).toEqual(['AAAA', 'BBBB']);
      expect([...items[0].data]).toEqual([1, 2, 3]);
      expect([...items[1].data]).toEqual([4]);
    });

    it('should stop at the zero terminator', () => {
      const buffer = Buffer.concat([
        klv('AAAA', 'B', 1, Buffer.from([1])),
        Buffer.alloc(8),
        klv('BBBB', 'B', 1, Buffer.from([2])),
      ]);
      expect([...gpmfItems(buffer)].map((item) => item.key)).toEqual(['AAAA']);
    });

    it('should stop at an item that is cut off', () => {
      const buffer = Buffer.concat([klv('AAAA', 'B', 1, Buffer.from([1])), klv('BBBB', 'l', 4, int32(1, 2, 3))]);
      expect([...gpmfItems(buffer.subarray(0, -4))].map((item) => item.key)).toEqual(['AAAA']);
    });
  });

  describe('gpmfFind', () => {
    it('should find items in nested levels', () => {
      const buffer = nested(
        'DEVC',
        klv('AAAA', 'B', 1, Buffer.from([1])),
        nested('STRM', klv('HLMT', 'B', 1, Buffer.from([7]))),
      );
      const found = [...gpmfFind(buffer, ['HLMT'])];
      expect(found).toHaveLength(1);
      expect([...found[0].data]).toEqual([7]);
    });
  });

  describe('gpmfNumbers', () => {
    it('should return one row per sample', () => {
      const [item] = gpmfItems(klv('ACCL', 's', 6, int16(1, -2, 3, 4, -5, 6)));
      expect(gpmfNumbers(item)).toEqual([
        [1, -2, 3],
        [4, -5, 6],
      ]);
    });

    it('should read unsigned, float and 64-bit values', () => {
      const data = Buffer.alloc(8);
      data.writeBigUInt64BE(1_234_567_890_123n);
      const [unsigned] = gpmfItems(klv('AAAA', 'L', 4, Buffer.from([0xff, 0xff, 0xff, 0xff])));
      const [long] = gpmfItems(klv('STMP', 'J', 8, data));
      const float = Buffer.alloc(4);
      float.writeFloatBE(1.5);
      const [real] = gpmfItems(klv('AAAA', 'f', 4, float));

      expect(gpmfNumbers(unsigned)).toEqual([[4_294_967_295]]);
      expect(gpmfNumbers(long)).toEqual([[1_234_567_890_123]]);
      expect(gpmfNumbers(real)).toEqual([[1.5]]);
    });

    it('should use the TYPE description for a complex item', () => {
      const data = Buffer.concat([int32(-5, 6), Buffer.from([0, 7, 0, 3])]);
      const [item] = gpmfItems(klv('GPS9', '?', 12, data));
      expect(gpmfNumbers(item, 'llSS')).toEqual([[-5, 6, 7, 3]]);
      expect(gpmfNumbers(item)).toBeNull();
      expect(gpmfNumbers(item, 'll[')).toBeNull();
    });

    it('should return null for text', () => {
      const [item] = gpmfItems(klv('MINF', 'c', 1, Buffer.from('HERO9 Black')));
      expect(gpmfNumbers(item)).toBeNull();
    });
  });

  describe('gpmfString and gpmfValue', () => {
    it('should drop the zero padding of text', () => {
      const [item] = gpmfItems(klv('MINF', 'c', 1, Buffer.from('HERO9 Black\0\0\0')));
      expect(gpmfString(item)).toBe('HERO9 Black');
      expect(gpmfValue(item)).toBe('HERO9 Black');
    });

    it('should return a single number or a flat list', () => {
      const [one] = gpmfItems(klv('PIMX', 'L', 4, int32(1600)));
      const [many] = gpmfItems(klv('VERS', 'B', 1, Buffer.from([8, 1, 2])));
      expect(gpmfValue(one)).toBe(1600);
      expect(gpmfValue(many)).toEqual([8, 1, 2]);
    });
  });

  describe('parseGpsUtc', () => {
    it('should parse the GPSU format as UTC', () => {
      expect(parseGpsUtc('250715011530.250')).toBe(Date.UTC(2025, 6, 15, 1, 15, 30, 250));
    });

    it('should reject other text', () => {
      expect(parseGpsUtc('')).toBeNull();
      expect(parseGpsUtc('000000000000.000')).toBeNull();
    });
  });
});
