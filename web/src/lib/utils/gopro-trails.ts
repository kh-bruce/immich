import { formatClock, toKmh } from '#lib/utils/gopro.ts';
import {
  GoproTrailConfidence,
  GoproTrailDifficulty,
  GoproTrailSegmentKind,
  GoproTrailWayKind,
  type GoproTrailMapDto,
  type GoproTrailSegmentDto,
} from '@immich/sdk';
import type { FeatureCollection, LineString } from 'geojson';
import type { MessageFormatter } from 'svelte-i18n';

// The trails a GoPro video went along (gopro/SPEC.md, section 4; gopro/PART3.md, step 4). The server
// matches the track to the trails; this file turns its segments into rows, labels and map lines.

/** How a trail is drawn: its difficulty, a lift, or "none" for a way without a difficulty. */
export type TrailStyle = 'green' | 'blue' | 'black' | 'double-black' | 'pro' | 'lift' | 'none';

/** The styles in the order of the legend, easiest first; ways without a difficulty are not in it. */
export const LEGEND_STYLES: TrailStyle[] = ['green', 'blue', 'black', 'double-black', 'pro', 'lift'];

// Difficulty names stay in the original English in every language (user, 2026-12-03).
const DIFFICULTY_NAMES: Record<GoproTrailDifficulty, string> = {
  [GoproTrailDifficulty.Green]: 'Green',
  [GoproTrailDifficulty.Blue]: 'Blue',
  [GoproTrailDifficulty.Black]: 'Black',
  [GoproTrailDifficulty.DoubleBlack]: 'Double Black',
  [GoproTrailDifficulty.Pro]: 'Pro Line',
};

// Seeking to the start of a segment can land a hair before it.
const TOLERANCE_SECONDS = 0.1;

export const getTrailStyle = (kind: string, difficulty: GoproTrailDifficulty | null): TrailStyle =>
  kind === GoproTrailWayKind.Lift ? 'lift' : (difficulty ?? 'none');

export const getStyleName = ($t: MessageFormatter, style: TrailStyle) =>
  style === 'lift' ? $t('gopro_trail_lift') : style === 'none' ? '' : DIFFICULTY_NAMES[style];

/** A trail or lift with a name; unnamed ways and time off the trails are the gray rows of the list. */
export const isNamedSegment = (segment: GoproTrailSegmentDto) =>
  segment.kind !== GoproTrailSegmentKind.Off && segment.name !== null;

/** The segment playing at a moment: the last one that has started. Before the first one, the first one. */
export const getSegmentIndexAt = (segments: GoproTrailSegmentDto[], seconds: number) => {
  let found = 0;
  for (const [index, segment] of segments.entries()) {
    if (segment.start <= seconds + TOLERANCE_SECONDS) {
      found = index;
    }
  }
  return segments.length > 0 ? found : -1;
};

/** The trail name for the map label and the HiLight rows; "Filthy Ape?" when unsure, nothing when unnamed. */
export const getTrailLabel = ($t: MessageFormatter, segment: GoproTrailSegmentDto | undefined) => {
  if (!segment || !isNamedSegment(segment)) {
    return;
  }
  return segment.confidence === GoproTrailConfidence.Low
    ? $t('gopro_trail_unsure', { values: { name: segment.name } })
    : (segment.name ?? undefined);
};

export const getTrailLabelAt = ($t: MessageFormatter, segments: GoproTrailSegmentDto[] | null, seconds: number) =>
  segments ? getTrailLabel($t, segments[getSegmentIndexAt(segments, seconds)]) : undefined;

export type TrailRow = {
  start: number;
  named: boolean;
  name: string;
  style: TrailStyle;
  // "0:16–0:25 · Pro Line · 86 m · top 45.8 km/h"; gray rows have no difficulty
  detail: string;
  confidence?: GoproTrailConfidence;
  // only when the match is unsure
  alternatives?: string;
};

export const getTrailRows = ($t: MessageFormatter, segments: GoproTrailSegmentDto[]): TrailRow[] =>
  segments.map((segment) => {
    const named = isNamedSegment(segment);
    const style = getTrailStyle(segment.kind, segment.difficulty);
    const parts = [
      `${formatClock(segment.start)}–${formatClock(segment.end)}`,
      named ? getStyleName($t, style) : '',
      `${Math.round(segment.distance)} m`,
      $t('gopro_trail_top_speed', { values: { speed: toKmh(segment.maxSpeed).toFixed(1) } }),
    ];
    const unsure = named && segment.confidence === GoproTrailConfidence.Low && segment.alternatives.length > 0;
    return {
      start: segment.start,
      named,
      name: named ? segment.name! : '',
      style,
      detail: parts.filter(Boolean).join(' · '),
      confidence: named ? (segment.confidence ?? undefined) : undefined,
      alternatives: unsure ? segment.alternatives.join($t('gopro_trail_list_separator')) : undefined,
    };
  });

export type TrailFeatures = FeatureCollection<LineString, { style: TrailStyle }>;

/** The trails and lifts of the map as GeoJSON lines, each with its style. */
export const getTrailFeatures = (map: GoproTrailMapDto): TrailFeatures => ({
  type: 'FeatureCollection',
  features: map.ways
    .filter((way) => way.latitude.length >= 2)
    .map((way) => ({
      type: 'Feature',
      properties: { style: getTrailStyle(way.kind, way.difficulty) },
      geometry: {
        type: 'LineString',
        coordinates: way.longitude.map((longitude, index) => [longitude, way.latitude[index]]),
      },
    })),
});

/** The day the trail data is from, for the source line: "2025-09-01" (the server sends midnight UTC). */
export const getTrailDataDay = (map: GoproTrailMapDto) => map.date.slice(0, 10);

/** The legend shows only the styles that are on this map. */
export const getLegendStyles = (map: GoproTrailMapDto) => {
  const present = new Set(map.ways.map((way) => getTrailStyle(way.kind, way.difficulty)));
  return LEGEND_STYLES.filter((style) => present.has(style));
};

type LinePaint = { color: string; width: number; dash?: number[]; opacity: number };

/**
How each style is drawn under the track. MapLibre needs plain colours: the design's colours on the dark map,
darker ones on the light map (gopro/PART3.md, step 4).
*/
export const getTrailPaint = (isDark: boolean): Record<TrailStyle, LinePaint> =>
  isDark
    ? {
        none: { color: '#3a3b40', width: 1.2, opacity: 1 },
        lift: { color: '#5a5b60', width: 1.4, dash: [5, 3], opacity: 1 },
        green: { color: '#3fae6a', width: 1.8, opacity: 0.75 },
        blue: { color: '#5b8def', width: 1.8, opacity: 0.7 },
        black: { color: '#9a9a9a', width: 1.8, opacity: 0.7 },
        'double-black': { color: '#9a9a9a', width: 2.2, dash: [3, 1.5], opacity: 0.8 },
        pro: { color: '#ef4444', width: 2.2, opacity: 0.8 },
      }
    : {
        none: { color: '#b8bcc4', width: 1.2, opacity: 1 },
        lift: { color: '#6a7282', width: 1.4, dash: [5, 3], opacity: 1 },
        green: { color: '#2f9a5a', width: 1.8, opacity: 0.8 },
        blue: { color: '#3b6fd8', width: 1.8, opacity: 0.8 },
        black: { color: '#262626', width: 1.8, opacity: 0.75 },
        'double-black': { color: '#262626', width: 2.2, dash: [3, 1.5], opacity: 0.85 },
        pro: { color: '#dc2626', width: 2.2, opacity: 0.85 },
      };

/** Bottom to top: plain ways first, the hardest trails last. */
export const MAP_STYLE_ORDER: TrailStyle[] = ['none', 'lift', 'green', 'blue', 'black', 'double-black', 'pro'];
