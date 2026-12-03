import { searchManager } from '#lib/managers/search-manager.svelte.ts';
import {
  fromGoproQuery,
  getGoproCountDtos,
  getGoproTermLabel,
  getGoproTermValue,
  getStatisticsDto,
  hasGoproFilter,
  toGoproQuery,
  type GoproSearchFilter,
} from '#lib/utils/gopro-search.ts';
import { AssetVisibility } from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

const $t = ((key: string, options?: { values?: Record<string, unknown> }) =>
  options?.values ? `${key} ${Object.values(options.values).join(' ')}` : key) as MessageFormatter;

const filter = (changes: Partial<GoproSearchFilter> = {}): GoproSearchFilter => ({
  ...fromGoproQuery({}),
  ...changes,
});
const events = { crash: false, airtime: false, impact: false, loud: false };

describe('the GoPro search filter', () => {
  afterEach(() => searchManager.reset());

  it('starts with nothing selected and the sliders at 0.5 s and 6.5 G', () => {
    expect(fromGoproQuery({})).toEqual({
      hasHilight: false,
      hasTrack: false,
      events,
      minAirtime: 0.5,
      minImpact: 6.5,
      minSpeed: 0,
      minDistance: 0,
      minDescent: 0,
    });
    expect(hasGoproFilter(filter())).toBe(false);
    expect(Object.values(toGoproQuery(filter())).filter((value) => value !== undefined)).toEqual([]);
  });

  it('searches only what is selected, in the units of the server', () => {
    // the sliders of air and impact are not selected, so their values are not searched
    expect(toGoproQuery(filter({ hasTrack: true, minAirtime: 0.9, minDistance: 1.5 }))).toMatchObject({
      goproHasTrack: true,
      goproMinAirtime: undefined,
      goproMinDistance: 1500,
    });

    const query = toGoproQuery(
      filter({
        hasHilight: true,
        events: { crash: true, airtime: true, impact: true, loud: true },
        minAirtime: 0.8,
        minImpact: 9.5,
        minSpeed: 30,
        minDescent: 250,
      }),
    );
    expect(query).toEqual({
      goproHasHilight: true,
      goproHasTrack: undefined,
      goproHasCrash: true,
      goproMinAirtime: 0.8,
      goproMinImpact: 9.5,
      goproIsLoud: true,
      goproMinSpeed: 30 / 3.6,
      goproMinDistance: undefined,
      goproMinDescent: 250,
    });
  });

  it('reads a search back into the same filter', () => {
    const selected = filter({
      hasHilight: true,
      hasTrack: true,
      events: { crash: false, airtime: true, impact: false, loud: true },
      minAirtime: 1.2,
      minSpeed: 35,
      minDistance: 2.5,
      minDescent: 150,
    });
    // 35 km/h is 9.722… m/s, and 35.00000000000001 km/h on the way back
    expect(fromGoproQuery(toGoproQuery(selected))).toEqual(selected);
  });

  it('goes through the search manager to the address of the search and back', () => {
    searchManager.setQuery({ goproHasCrash: true, goproMinImpact: 8, goproMinSpeed: 50 / 3.6 });
    expect(searchManager.filter.gopro).toEqual(
      filter({ events: { ...events, crash: true, impact: true }, minImpact: 8, minSpeed: 50 }),
    );

    searchManager.filter.gopro.hasHilight = true;
    // the conditions are in the order of the filter, so the chips of the results are too; the address leaves
    // out what is undefined
    const keys = Object.entries(searchManager.getQuery())
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);
    expect(keys).toEqual(['goproHasHilight', 'goproHasCrash', 'goproMinImpact', 'goproMinSpeed']);

    searchManager.reset();
    expect(hasGoproFilter(searchManager.filter.gopro)).toBe(false);
  });
});

describe('the counts of the GoPro search', () => {
  it('count the assets of the timeline, without paging and unset options', () => {
    expect(getStatisticsDto({ page: 2, size: 100, withExif: true, city: 'Whistler', isFavorite: undefined })).toEqual({
      visibility: AssetVisibility.Timeline,
      city: 'Whistler',
    });
    expect(getStatisticsDto({ visibility: AssetVisibility.Archive, goproHasHilight: true })).toEqual({
      visibility: AssetVisibility.Archive,
      goproHasHilight: true,
    });
  });

  it('have no count for searches that statistics cannot count', () => {
    expect(getStatisticsDto({ query: 'bike park', goproHasHilight: true })).toBeUndefined();
    expect(getStatisticsDto({ queryAssetId: 'asset-1' })).toBeUndefined();
    expect(getStatisticsDto({ originalFileName: 'GX01' })).toBeUndefined();
    expect(getStatisticsDto({ originalPath: '/mnt' })).toBeUndefined();
    // the search manager leaves the options it does not use undefined
    expect(getStatisticsDto({ query: undefined, ocr: 'STOP' })).toEqual({
      visibility: AssetVisibility.Timeline,
      ocr: 'STOP',
    });
  });

  it('count the search now and each button with it on, the events at the value of their slider', () => {
    const base = { visibility: AssetVisibility.Timeline, goproHasTrack: true };
    expect(getGoproCountDtos(base, filter({ minAirtime: 0.7, minImpact: 8 }))).toEqual({
      total: base,
      hilight: { ...base, goproHasHilight: true },
      crash: { ...base, goproHasCrash: true },
      airtime: { ...base, goproMinAirtime: 0.7 },
      impact: { ...base, goproMinImpact: 8 },
      loud: { ...base, goproIsLoud: true },
    });

    // without a GoPro condition, a minimum impact of 0 still counts only GoPro videos
    const other = { visibility: AssetVisibility.Timeline, city: 'Whistler' };
    expect(getGoproCountDtos(other, filter()).total).toEqual({ ...other, goproMinImpact: 0 });
  });
});

describe('the GoPro conditions on the search results', () => {
  it('name each condition and show its value', () => {
    expect(getGoproTermLabel($t, 'goproHasHilight')).toBe('gopro_search_hilight');
    expect(getGoproTermLabel($t, 'goproMinAirtime')).toBe('gopro_sensor_kind_airtime');
    expect(getGoproTermLabel($t, 'goproMinSpeed')).toBe('gopro_track_max_speed');

    // buttons that are on have no value
    expect(getGoproTermValue($t, 'goproHasHilight', true)).toBeUndefined();
    expect(getGoproTermValue($t, 'goproIsLoud', false)).toBe('no');
    expect(getGoproTermValue($t, 'goproMinAirtime', 0.5)).toBe('gopro_search_term_airtime gopro_sensor_seconds 0.5');
    expect(getGoproTermValue($t, 'goproMinImpact', 6.5)).toBe('gopro_search_term_impact 6.5 G');
    expect(getGoproTermValue($t, 'goproMinSpeed', 30 / 3.6)).toBe('≥ 30 km/h');
    expect(getGoproTermValue($t, 'goproMinDistance', 1500)).toBe('≥ 1.5 km');
    expect(getGoproTermValue($t, 'goproMinDescent', 100)).toBe('≥ 100 m');
  });
});
