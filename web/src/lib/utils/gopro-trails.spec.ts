import {
  MAP_STYLE_ORDER,
  getLegendStyles,
  getSegmentIndexAt,
  getStyleName,
  getTrailDataDay,
  getTrailFeatures,
  getTrailLabelAt,
  getTrailPaint,
  getTrailRows,
  getTrailStyle,
} from '#lib/utils/gopro-trails.ts';
import { goproTrailMap, goproTrails } from '#test/unit/gopro-data.ts';
import {
  GoproTrailConfidence,
  GoproTrailDifficulty,
  GoproTrailSegmentKind,
  GoproTrailWayKind,
  type GoproTrailSegmentDto,
} from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

// Shows the key and its values, so the tests see which message was picked; the list separator is real.
const $t = ((key: string, options?: { values?: Record<string, unknown> }) => {
  if (key === 'gopro_trail_list_separator') {
    return '、';
  }
  return options?.values ? `${key}${JSON.stringify(options.values)}` : key;
}) as MessageFormatter;

const segments = goproTrails();

// Time after the last trail, away from every way.
const off: GoproTrailSegmentDto = {
  kind: GoproTrailSegmentKind.Off,
  start: 102.44,
  end: 110.2,
  name: null,
  difficulty: null,
  confidence: null,
  distance: 20.4,
  maxSpeed: 2,
  alternatives: [],
};

// A way without a name, such as a service road.
const unnamed: GoproTrailSegmentDto = {
  ...off,
  kind: GoproTrailSegmentKind.Trail,
  confidence: GoproTrailConfidence.High,
};

describe('gopro trail utils', () => {
  it('draws trails by difficulty, lifts on their own, and ways without a difficulty plain', () => {
    expect(getTrailStyle(GoproTrailWayKind.Trail, GoproTrailDifficulty.DoubleBlack)).toBe('double-black');
    expect(getTrailStyle(GoproTrailWayKind.Trail, GoproTrailDifficulty.Pro)).toBe('pro');
    expect(getTrailStyle(GoproTrailWayKind.Lift, null)).toBe('lift');
    expect(getTrailStyle(GoproTrailWayKind.Trail, null)).toBe('none');
    expect(getTrailStyle(GoproTrailSegmentKind.Off, null)).toBe('none');
  });

  it('keeps the difficulty names in English', () => {
    expect(getStyleName($t, 'green')).toBe('Green');
    expect(getStyleName($t, 'double-black')).toBe('Double Black');
    expect(getStyleName($t, 'pro')).toBe('Pro Line');
    expect(getStyleName($t, 'lift')).toBe('gopro_trail_lift');
    expect(getStyleName($t, 'none')).toBe('');
  });

  it('finds the segment playing at a moment', () => {
    expect(getSegmentIndexAt(segments, 0)).toBe(0);
    expect(getSegmentIndexAt(segments, 8.4)).toBe(0);
    // seeking to the start of a segment can land a hair before it
    expect(getSegmentIndexAt(segments, 8.45)).toBe(1);
    expect(getSegmentIndexAt(segments, 60)).toBe(3);
    expect(getSegmentIndexAt(segments, 200)).toBe(5);
    expect(getSegmentIndexAt([], 10)).toBe(-1);
  });

  it('names the trail at a moment, with a question mark when unsure', () => {
    expect(getTrailLabelAt($t, segments, 10)).toBe('Lower A-Line');
    expect(getTrailLabelAt($t, segments, 70)).toBe('Lower Ez Does It');
    expect(getTrailLabelAt($t, segments, 40)).toBe('gopro_trail_unsure{"name":"Naughty Hands"}');
    expect(getTrailLabelAt($t, [...segments, off], 105)).toBeUndefined();
    expect(getTrailLabelAt($t, [unnamed], 105)).toBeUndefined();
    expect(getTrailLabelAt($t, [], 10)).toBeUndefined();
    expect(getTrailLabelAt($t, null, 10)).toBeUndefined();
  });

  it('makes a row for each segment, gray rows without a name or difficulty', () => {
    const rows = getTrailRows($t, [...segments, unnamed]);

    expect(rows[0]).toEqual({
      start: 0.14,
      named: true,
      name: 'Longhorn',
      style: 'blue',
      detail: '0:00–0:08 · Blue · 36 m · gopro_trail_top_speed{"speed":"34.5"}',
      confidence: GoproTrailConfidence.High,
      alternatives: undefined,
    });
    expect(rows[6]).toEqual({
      start: 102.44,
      named: false,
      name: '',
      style: 'none',
      detail: '1:42–1:50 · 20 m · gopro_trail_top_speed{"speed":"7.2"}',
      confidence: undefined,
      alternatives: undefined,
    });
  });

  it('lists the other possible trails only when unsure', () => {
    const rows = getTrailRows($t, segments);

    expect(rows.map(({ alternatives }) => alternatives)).toEqual([
      undefined,
      // a sure match keeps its merged short pieces to itself
      undefined,
      'Lower Ez Does It、Lower A-Line、Hornet',
      'Hornet',
      undefined,
      undefined,
    ]);
    expect(rows.map(({ confidence }) => confidence)).toEqual(['high', 'high', 'low', 'low', 'medium', 'high']);
  });

  it('turns the trail map into lines, each with its style', () => {
    const map = goproTrailMap();
    const features = getTrailFeatures(map).features;

    expect(features.map(({ properties }) => properties.style)).toEqual(['blue', 'black', 'none', 'lift']);
    expect(features[1].geometry.coordinates).toEqual([
      [-122.9501, 50.1001],
      [-122.9502, 50.1002],
      [-122.9503, 50.1003],
    ]);

    const short = { ...map, ways: [{ ...map.ways[0], latitude: [50.1], longitude: [-122.95] }] };
    expect(getTrailFeatures(short).features).toEqual([]);
  });

  it('gives the day of the trail data without the time', () => {
    expect(getTrailDataDay(goproTrailMap())).toBe('2025-09-01');
  });

  it('puts only the styles on the map in the legend, easiest first', () => {
    expect(getLegendStyles(goproTrailMap())).toEqual(['blue', 'black', 'lift']);
    expect(getLegendStyles({ ...goproTrailMap(), ways: [] })).toEqual([]);
  });

  it('paints every style on light and dark maps, lifts and Double Black dashed', () => {
    for (const isDark of [false, true]) {
      const paint = getTrailPaint(isDark);
      expect(Object.keys(paint).toSorted()).toEqual(MAP_STYLE_ORDER.toSorted());
      expect(paint.lift.dash).toBeDefined();
      expect(paint['double-black'].dash).toBeDefined();
      expect(paint.black.dash).toBeUndefined();
      expect(paint.black.color).toBe(paint['double-black'].color);
    }
  });
});
