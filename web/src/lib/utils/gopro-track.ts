import { toKmh, valueAt } from '#lib/utils/gopro.ts';
import type { GoproTrackDto } from '@immich/sdk';

// The GPS track on the map and in the elevation profile (gopro/SPEC.md, sections 2 and 3).

/** A map position as [longitude, latitude], the order MapLibre and GeoJSON use. */
export type LngLat = [number, number];

export const getTrackLine = ({ longitude, latitude }: GoproTrackDto): LngLat[] =>
  longitude.map((lng, index): LngLat => [lng, latitude[index]]);

// A loop instead of Math.min(...values): a long video has tens of thousands of points.
const extent = (values: number[]) => {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
};

export const getTrackBounds = (track: GoproTrackDto): [LngLat, LngLat] => {
  const longitude = extent(track.longitude);
  const latitude = extent(track.latitude);
  return [
    [longitude.min, latitude.min],
    [longitude.max, latitude.max],
  ];
};

/**
Which way the label of the current position grows, so a long trail name stays on the map: in the left third of
the track it starts at the marker, in the right third it ends there.
*/
export const getLabelAlign = ([[west], [east]]: [LngLat, LngLat], [longitude]: LngLat) => {
  const fraction = east > west ? (longitude - west) / (east - west) : 0.5;
  if (fraction < 1 / 3) {
    return 'start';
  }
  return fraction > 2 / 3 ? 'end' : 'center';
};

/** Where the camera was at a moment of the video, with its speed in km/h and its altitude in metres. */
export const getTrackPoint = (track: GoproTrackDto, time: number) => {
  const longitude = valueAt(track.t, track.longitude, time);
  const latitude = valueAt(track.t, track.latitude, time);
  if (longitude === undefined || latitude === undefined) {
    return;
  }
  return {
    lngLat: [longitude, latitude] as LngLat,
    speed: toKmh(valueAt(track.t, track.speed, time) ?? 0),
    altitude: valueAt(track.t, track.altitude, time) ?? 0,
  };
};

/** The part of the line already ridden: the points up to `time`, ending exactly at the current position. */
export const getPlayedLine = (line: LngLat[], track: GoproTrackDto, time: number): LngLat[] => {
  const point = getTrackPoint(track, time);
  if (!point || time <= track.t[0]) {
    return [];
  }
  let count = 0;
  while (count < line.length && track.t[count] <= time) {
    count++;
  }
  const done = line.slice(0, count);
  return count === line.length || track.t[count - 1] === time ? done : [...done, point.lngLat];
};

/** Where `time` falls between the first and the last point of the track, from 0 to 1. */
export const getTrackFraction = ({ t }: GoproTrackDto, time: number) => {
  const start = t[0] ?? 0;
  const span = (t.at(-1) ?? 0) - start;
  return span > 0 ? Math.min(1, Math.max(0, (time - start) / span)) : 0;
};

/**
The elevation profile as SVG paths in a `width` × `height` box: time from left to right, altitude from the
lowest point to the highest, `padding` from the bottom and the top edge (room for the labels), or across the
middle when it never changes. `area` is the line closed along the bottom edge, for the fill.
*/
export const getElevationPaths = ({ t, altitude }: GoproTrackDto, width: number, height: number, padding = 0) => {
  const count = Math.min(t.length, altitude.length);
  if (count < 2) {
    return;
  }
  const start = t[0];
  const span = t[count - 1] - start || 1;
  const { min: low, max: high } = extent(altitude);
  const range = high - low;
  const round = (value: number) => Math.round(value * 10) / 10;
  const points: string[] = [];
  for (let index = 0; index < count; index++) {
    const x = round(((t[index] - start) / span) * width);
    const y = round(
      range > 0 ? height - padding - ((altitude[index] - low) / range) * (height - 2 * padding) : height / 2,
    );
    points.push(`${x},${y}`);
  }
  const line = `M${points.join('L')}`;
  return { line, area: `${line}L${width},${height}L0,${height}Z` };
};
