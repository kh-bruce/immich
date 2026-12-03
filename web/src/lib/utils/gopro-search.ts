import type { GoproEventKind } from '#lib/utils/gopro-sensors.ts';
import { toKmh } from '#lib/utils/gopro.ts';
import { AssetVisibility, type MetadataSearchDto, type SmartSearchDto, type StatisticsSearchDto } from '@immich/sdk';
import type { MessageFormatter, Translations } from 'svelte-i18n';

// The GoPro filter of Immich's search (gopro/SPEC.md section 5, gopro/PART3.md step 5). The filter keeps the
// values of the sliders; the search sends the server's units: m/s, metres, seconds and g.

/** The GoPro conditions of the search filter. A minimum of 0 is any. */
export type GoproSearchFilter = {
  hasHilight: boolean;
  hasTrack: boolean;
  /** The events of 「影片裡有」 that are selected. Air and impact use the sliders below. */
  events: Record<GoproEventKind, boolean>;
  /** seconds, the longest air at least */
  minAirtime: number;
  /** g, the biggest impact at least */
  minImpact: number;
  /** km/h, the top speed at least */
  minSpeed: number;
  /** km */
  minDistance: number;
  /** metres */
  minDescent: number;
};

/** The order of the event buttons, as in the design. */
export const GOPRO_SEARCH_EVENTS: GoproEventKind[] = ['crash', 'airtime', 'impact', 'loud'];

/** The ranges of the sliders. Air and impact start at 0.5 s and 6.5 g each time the filter is opened. */
export const GOPRO_SLIDERS = {
  airtime: { min: 0.2, max: 1.5, step: 0.1, start: 0.5 },
  impact: { min: 4.5, max: 12, step: 0.5, start: 6.5 },
  speed: { min: 0, max: 60, step: 5 },
  distance: { min: 0, max: 3.5, step: 0.5 },
  descent: { min: 0, max: 450, step: 50 },
} as const;

type GoproSearchDto = Pick<
  StatisticsSearchDto,
  | 'goproHasHilight'
  | 'goproHasTrack'
  | 'goproHasCrash'
  | 'goproMinAirtime'
  | 'goproMinImpact'
  | 'goproIsLoud'
  | 'goproMinSpeed'
  | 'goproMinDistance'
  | 'goproMinDescent'
>;
export type GoproSearchKey = keyof GoproSearchDto;

// The names of the conditions on the search results, in the order of the filter.
const TERM_LABELS: Record<GoproSearchKey, Translations> = {
  goproHasHilight: 'gopro_search_hilight',
  goproHasTrack: 'gopro_search_track',
  goproHasCrash: 'gopro_sensor_kind_crash',
  goproMinAirtime: 'gopro_sensor_kind_airtime',
  goproMinImpact: 'gopro_sensor_kind_impact',
  goproIsLoud: 'gopro_sensor_kind_loud',
  goproMinSpeed: 'gopro_track_max_speed',
  goproMinDistance: 'gopro_track_distance',
  goproMinDescent: 'gopro_track_descent',
};
const GOPRO_SEARCH_KEYS = Object.keys(TERM_LABELS) as GoproSearchKey[];

export const isGoproTerm = (key: string): key is GoproSearchKey => Object.hasOwn(TERM_LABELS, key);

const isSet = (value: unknown) => value !== undefined && value !== null;

export const hasGoproTerms = (query: Partial<Record<string, unknown>>) =>
  GOPRO_SEARCH_KEYS.some((key) => isSet(query[key]));

export const hasGoproFilter = (filter: GoproSearchFilter) => hasGoproTerms(toGoproQuery(filter));

/** Rounds to the precision of the sliders, so a speed that went to m/s and back is 30 km/h again. */
const round = (value: number) => Math.round(value * 10) / 10;

export const fromGoproQuery = (query: MetadataSearchDto | SmartSearchDto): GoproSearchFilter => ({
  hasHilight: query.goproHasHilight === true,
  hasTrack: query.goproHasTrack === true,
  events: {
    crash: query.goproHasCrash === true,
    airtime: isSet(query.goproMinAirtime),
    impact: isSet(query.goproMinImpact),
    loud: query.goproIsLoud === true,
  },
  minAirtime: query.goproMinAirtime ?? GOPRO_SLIDERS.airtime.start,
  minImpact: query.goproMinImpact ?? GOPRO_SLIDERS.impact.start,
  minSpeed: query.goproMinSpeed ? round(toKmh(query.goproMinSpeed)) : 0,
  minDistance: query.goproMinDistance ? round(query.goproMinDistance / 1000) : 0,
  minDescent: query.goproMinDescent ? round(query.goproMinDescent) : 0,
});

/** Only what is selected goes into the search: the buttons that are on and the minimums above 0. */
export const toGoproQuery = ({ hasHilight, hasTrack, events, ...filter }: GoproSearchFilter): GoproSearchDto => ({
  goproHasHilight: hasHilight || undefined,
  goproHasTrack: hasTrack || undefined,
  goproHasCrash: events.crash || undefined,
  goproMinAirtime: events.airtime ? filter.minAirtime : undefined,
  goproMinImpact: events.impact ? filter.minImpact : undefined,
  goproIsLoud: events.loud || undefined,
  goproMinSpeed: filter.minSpeed > 0 ? filter.minSpeed / 3.6 : undefined,
  goproMinDistance: filter.minDistance > 0 ? filter.minDistance * 1000 : undefined,
  goproMinDescent: filter.minDescent > 0 ? filter.minDescent : undefined,
});

type SearchOnlyKey = Exclude<keyof MetadataSearchDto | keyof SmartSearchDto, keyof StatisticsSearchDto>;

// The search options that the statistics endpoint does not have. Paging and what a result shows are left out of a
// count; with any of the others the count would be wrong, so there is none.
const SEARCH_ONLY_KEYS: Record<SearchOnlyKey, 'skip' | 'uncountable'> = {
  cursor: 'skip',
  language: 'skip',
  order: 'skip',
  orderBy: 'skip',
  page: 'skip',
  size: 'skip',
  withExif: 'skip',
  withPeople: 'skip',
  checksum: 'uncountable',
  encodedVideoPath: 'uncountable',
  id: 'uncountable',
  originalFileName: 'uncountable',
  originalPath: 'uncountable',
  previewPath: 'uncountable',
  query: 'uncountable',
  queryAssetId: 'uncountable',
  thumbnailPath: 'uncountable',
  withDeleted: 'uncountable',
  withStacked: 'uncountable',
};

/**
The statistics search that counts the results of a search, with the same default as the search page: assets on
the timeline. `undefined` when the search cannot be counted: a smart search ranks every asset, and the
statistics have no file name or path.
*/
export const getStatisticsDto = (
  search: MetadataSearchDto | SmartSearchDto | Partial<Record<string, unknown>>,
): StatisticsSearchDto | undefined => {
  const dto: Record<string, unknown> = { visibility: AssetVisibility.Timeline };
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined) {
      continue;
    }
    const searchOnly = Object.hasOwn(SEARCH_ONLY_KEYS, key) ? SEARCH_ONLY_KEYS[key as SearchOnlyKey] : undefined;
    if (searchOnly === 'uncountable') {
      return;
    }
    if (!searchOnly) {
      dto[key] = value;
    }
  }
  return dto as StatisticsSearchDto;
};

export type GoproCountKey = 'total' | 'hilight' | GoproEventKind;

/**
The counts of the GoPro filter: the videos that match now, and for each button the videos that would match with
it on, with everything else as it is. The events count at the value of their slider.
*/
export const getGoproCountDtos = (base: StatisticsSearchDto, filter: GoproSearchFilter) => {
  const dtos: Record<GoproCountKey, StatisticsSearchDto> = {
    // a minimum impact of 0 keeps every GoPro video, so the count without any GoPro condition is of GoPro videos
    total: hasGoproTerms(base) ? base : { ...base, goproMinImpact: 0 },
    hilight: { ...base, goproHasHilight: true },
    crash: { ...base, goproHasCrash: true },
    airtime: { ...base, goproMinAirtime: filter.minAirtime },
    impact: { ...base, goproMinImpact: filter.minImpact },
    loud: { ...base, goproIsLoud: true },
  };
  return dtos;
};

export const formatSeconds = ($t: MessageFormatter, seconds: number) =>
  $t('gopro_sensor_seconds', { values: { count: seconds.toFixed(1) } });
export const formatG = (g: number) => `${g.toFixed(1)} G`;
export const formatKmh = (kmh: number) => `${kmh} km/h`;
export const formatKm = (km: number) => `${km.toFixed(1)} km`;
export const formatMetres = (metres: number) => `${metres} m`;

export const getGoproTermLabel = ($t: MessageFormatter, key: GoproSearchKey) => $t(TERM_LABELS[key]);

/** The value of a condition on the search results, e.g. 「最長 ≥ 0.5 秒」; `undefined` for a button that is on. */
export const getGoproTermValue = ($t: MessageFormatter, key: GoproSearchKey, value: unknown) => {
  if (typeof value === 'boolean') {
    return value ? undefined : $t('no');
  }
  if (typeof value !== 'number') {
    return;
  }
  switch (key) {
    case 'goproMinAirtime': {
      return $t('gopro_search_term_airtime', { values: { seconds: formatSeconds($t, value) } });
    }
    case 'goproMinImpact': {
      return $t('gopro_search_term_impact', { values: { g: formatG(value) } });
    }
    case 'goproMinSpeed': {
      return `≥ ${formatKmh(round(toKmh(value)))}`;
    }
    case 'goproMinDistance': {
      return `≥ ${formatKm(round(value / 1000))}`;
    }
    default: {
      return `≥ ${formatMetres(round(value))}`;
    }
  }
};
