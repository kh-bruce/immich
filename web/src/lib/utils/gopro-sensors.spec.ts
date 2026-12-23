import {
  formatAgo,
  formatDb,
  formatIn,
  getEventDetail,
  getEventLine,
  getEventLists,
  getEventMarks,
  getNeighbours,
  getNextEvent,
  getSeriesValue,
  getSpeedScale,
  getTileState,
  type GoproEventLists,
} from '#lib/utils/gopro-sensors.ts';
import { goproData } from '#test/unit/gopro-data.ts';
import type { GoproSeriesDto } from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

// Shows the key and its values, so the tests see which message was picked.
const $t = ((key: string, options?: { values?: Record<string, unknown> }) =>
  options?.values ? `${key}${JSON.stringify(options.values)}` : key) as MessageFormatter;

const lists = getEventLists(goproData());

describe('gopro sensor utils', () => {
  it('numbers the events of each kind in time order', () => {
    expect(lists.airtime.map(({ index, t }) => [index, t])).toEqual([
      [1, 14.33],
      [2, 49.83],
      [3, 56.05],
      [4, 66.56],
      [5, 69.92],
    ]);
    expect(lists.airtime[0].end).toBeCloseTo(14.99);
    expect(lists.impact[3]).toEqual({ kind: 'impact', index: 4, t: 70.42, end: 70.42, value: 5.4 });
    expect(lists.crash).toEqual([]);

    const unsorted = getEventLists(
      goproData({
        events: {
          airtime: [],
          impacts: [],
          crashes: [],
          loud: [
            { t: 9, db: -4 },
            { t: 2, db: -3 },
          ],
        },
      }),
    );
    expect(unsorted.loud.map(({ index, t }) => [index, t])).toEqual([
      [1, 2],
      [2, 9],
    ]);
  });

  it('follows playback through the events of a tile', () => {
    expect(getTileState(lists.airtime, 0)).toMatchObject({
      done: 0,
      live: undefined,
      next: lists.airtime[0],
      states: ['next', 'later', 'later', 'later', 'later'],
    });

    // In the air, then "just now" for 3 seconds after landing.
    expect(getTileState(lists.airtime, 14.5)).toMatchObject({ done: 1, live: lists.airtime[0], inProgress: true });
    expect(getTileState(lists.airtime, 17)).toMatchObject({ live: lists.airtime[0], inProgress: false });
    expect(getTileState(lists.airtime, 18.5)).toMatchObject({
      done: 1,
      live: undefined,
      next: lists.airtime[1],
      states: ['done', 'next', 'later', 'later', 'later'],
    });

    expect(getTileState(lists.airtime, 100)).toMatchObject({ done: 5, live: undefined, next: undefined });
  });

  it('fills a lane of the timeline with the buttons of its events', () => {
    const at = (t: number, index: number) => ({ kind: 'impact' as const, index, t, end: t, value: 5 });
    const marks = getEventMarks([at(10, 1), at(20, 2), at(20, 3), at(90, 4)], 15, 100);

    // each reaches halfway to its neighbours, also when two events are at the same moment
    expect(marks.map(({ left, width }) => [left, left + width])).toEqual([
      [0, 15],
      [15, 20],
      [20, 55],
      [55, 100],
    ]);
    // the marks are where the events are
    const places = marks.map(({ left, width, position }) => left + (width * position) / 100);
    expect(places.map((place) => Math.round(place * 1000) / 1000)).toEqual([10, 20, 20, 90]);
    expect(marks.map(({ state }) => state)).toEqual(['done', 'next', 'later', 'later']);

    expect(getEventMarks([], 0, 100)).toEqual([]);
    expect(getEventMarks([at(0, 1)], 0, 0)).toEqual([]);
  });

  it('finds the previous and next event of any kind', () => {
    const at = (time: number, jumpedTo?: number) => {
      const { previous, next } = getNeighbours(lists, time, jumpedTo);
      return [previous && `${previous.kind} ${previous.index}`, next && `${next.kind} ${next.index}`];
    };

    expect(at(0)).toEqual([undefined, 'loud 1']);
    expect(at(20)).toEqual(['airtime 1', 'loud 2']);
    expect(at(100)).toEqual(['loud 5', undefined]);

    // Right after jumping to loud 2 (29.8), the video is 1.5 s before it: "next" moves on to the event after it.
    expect(at(28.3, 29.8)).toEqual(['airtime 1', 'impact 1']);
    expect(at(28.3)).toEqual(['airtime 1', 'loud 2']);
    // Far from the event jumped to, it does not matter any more.
    expect(at(20, 29.8)).toEqual(['airtime 1', 'loud 2']);
  });

  it('finds the next event of one kind, and moves on right after a jump', () => {
    const at = (time: number, jumpedTo?: number) => getNextEvent(lists.airtime, time, jumpedTo)?.index;
    expect(at(0)).toBe(1);
    expect(at(48.33, 49.83)).toBe(3);
    expect(at(68.42, 69.92)).toBeUndefined();
    expect(at(80)).toBeUndefined();
  });

  it('steps past events at the same moment', () => {
    const same: GoproEventLists = {
      ...getEventLists(goproData({ events: { airtime: [], impacts: [{ t: 50, g: 8.5 }], loud: [], crashes: [] } })),
      crash: [{ kind: 'crash', index: 1, t: 50, end: 50, value: 8.5 }],
    };
    expect(getNeighbours(same, 48.5, 50).next).toBeUndefined();
    expect(getNeighbours(same, 48.5).next?.kind).toBe('impact');
  });

  it('reads the per-second sensor values', () => {
    const series = goproData().series as GoproSeriesDto;
    expect(getSeriesValue(series, 'gMax', 0)).toBe(1.1);
    expect(getSeriesValue(series, 'gMax', 1.9)).toBe(2.3);
    expect(getSeriesValue(series, 'gMax', 99)).toBe(1.4);
    expect(getSeriesValue({ ...series, wind: [] }, 'wind', 1)).toBeNull();
    expect(getSeriesValue({ ...series, lean: [null, 3] }, 'lean', 0)).toBeNull();
  });

  it('formats levels, waits and events', () => {
    expect(getSpeedScale(46.7)).toBe(50);
    expect(getSpeedScale(50)).toBe(50);
    expect(getSpeedScale(0)).toBe(10);
    expect(formatDb(-3)).toBe('−3 dB');
    expect(formatDb(0)).toBe('0 dB');

    expect(formatIn($t, 2.2)).toBe(String.raw`gopro_sensor_in{"duration":"gopro_sensor_seconds{\"count\":3}"}`);
    expect(formatIn($t, 64.2)).toBe('gopro_sensor_in{"duration":"1:05"}');
    expect(formatAgo($t, 0.4)).toBe('gopro_sensor_just_now');

    expect(getEventDetail($t, lists.airtime[1])).toBe('gopro_sensor_airtime_detail{"seconds":"0.69"}');
    expect(getEventDetail($t, lists.loud[0])).toBe('gopro_sensor_loud_detail{"db":"−3 dB"}');
    expect(getEventLine($t, lists.impact[0])).toBe('gopro_sensor_kind_impact · gopro_sensor_nth{"index":1} · 5.0 G');
    expect(getEventLine($t, { kind: 'crash', index: 1, t: 1, end: 1, value: 8 })).toBe(
      'gopro_sensor_kind_crash · gopro_sensor_nth{"index":1}',
    );
  });
});
