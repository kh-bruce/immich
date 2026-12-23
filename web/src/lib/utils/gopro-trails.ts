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
import type { MessageFormatter, Translations } from 'svelte-i18n';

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

/**
The label of a match that is not sure; a sure one has none (user, 2026-12-04). `chip` is for the trail list, where
Immich's warning and danger scales turn over in dark mode; `onVideo` is for the bubble on the video, always dark.
*/
export const TRAIL_CONFIDENCE: Partial<
  Record<GoproTrailConfidence, { key: Translations; chip: string; onVideo: string }>
> = {
  [GoproTrailConfidence.Medium]: {
    key: 'gopro_trail_confidence_medium',
    chip: 'border-warning-200 bg-warning-50 text-warning-900',
    onVideo: 'text-[#ffeedd]',
  },
  [GoproTrailConfidence.Low]: {
    key: 'gopro_trail_confidence_low',
    chip: 'border-danger-200 bg-danger-50 text-danger-900',
    onVideo: 'text-[#f9b5b5]',
  },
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

/** A piece of the progress bar in trail mode: a segment, or a stretch without trail data ("unknown"). */
export type TrailBarPiece = {
  start: number;
  end: number;
  style: TrailStyle | 'unknown';
  // percent of the bar
  left: number;
  width: number;
  segment?: GoproTrailSegmentDto;
};

/**
The pieces of the progress bar (gopro/PART3.md, step 4.5): each segment in its difficulty colour, unnamed
ways and time off the trails gray like the gray rows of the list, and the time without GPS before, between or
after the segments as "unknown".
*/
export const getTrailBarPieces = (segments: GoproTrailSegmentDto[], duration: number): TrailBarPiece[] => {
  if (!(duration > 0)) {
    return [];
  }
  const pieces: TrailBarPiece[] = [];
  const add = (start: number, end: number, style: TrailBarPiece['style'], segment?: GoproTrailSegmentDto) => {
    if (end <= start) {
      return;
    }
    pieces.push({
      start,
      end,
      style,
      left: (start / duration) * 100,
      width: ((end - start) / duration) * 100,
      segment,
    });
  };
  let time = 0;
  for (const segment of segments) {
    const start = Math.min(Math.max(segment.start, time), duration);
    const end = Math.min(segment.end, duration);
    add(time, start, 'unknown');
    add(start, end, isNamedSegment(segment) ? getTrailStyle(segment.kind, segment.difficulty) : 'none', segment);
    time = Math.max(time, end);
  }
  add(time, duration, 'unknown');
  return pieces;
};

/** The piece under a moment of the video, for the hover outline and the trail in the time preview. */
export const getTrailBarPieceAt = (pieces: TrailBarPiece[], seconds: number) =>
  pieces.find((piece) => seconds < piece.end) ?? pieces.at(-1);

/**
The colours of the progress bar. The player is always dark, so these are the dark-map colours, with black
trails lighter than on the map so they show on the black gradient behind the controls (the `Player` board).
*/
const TRAIL_BAR_COLORS: Record<TrailBarPiece['style'], string> = {
  green: '#3fae6a',
  blue: '#5b8def',
  black: '#c4c4c4',
  'double-black': '#c4c4c4',
  pro: '#ef4444',
  lift: '#99a1af',
  none: '#6a7282',
  unknown: 'rgb(255 255 255 / 0.2)',
};

/**
CSS background of a piece: dashed for lifts, like their line on the map. Double Black is solid and has the colour of
Black on the progress bar (user, 2026-12-04).
*/
export const getTrailBarBackground = (style: TrailBarPiece['style']) => {
  const color = TRAIL_BAR_COLORS[style];
  return style === 'lift' ? `repeating-linear-gradient(90deg, ${color} 0 3px, transparent 3px 5px)` : color;
};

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
