import { queryClient } from '#lib/queries/client.ts';
import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
import { payload } from '#test/common/payloads.ts';
import {
  GoproTrailConfidence,
  GoproTrailDifficulty,
  GoproTrailSegmentKind,
  GoproTrailWayKind,
  type GoproDataDto,
  type GoproTrailMapDto,
  type GoproTrailSegmentDto,
} from '@immich/sdk';

/** A small GoPro data set shaped like GX012161 (gopro/PART1.md, step 4). */
export const goproData = (overrides: Partial<GoproDataDto> = {}): GoproDataDto => ({
  duration: 102.2,
  timeLapse: false,
  muid: '00112233445566778899aabbccddeeff0102030405060708090a000000000000',
  camera: { model: 'HERO9 Black', serial: 'C3440000000000', firmware: 'HD9.01.01.72.00' },
  settings: { VFOV: 'W', EISA: 'HS EIS', PTWB: '5000K', PTEV: '-0.5', OREN: 'L', ZFOV: 138.4 },
  hilights: [
    { time: 33_933, hmmt: true, hlmt: false, type: null },
    { time: 37_671, hmmt: true, hlmt: false, type: null },
    { time: 56_783, hmmt: true, hlmt: false, type: null },
  ],
  gpsTime: { start: 1_752_546_228_231, end: 1_752_546_330_767 },
  gps: {
    distance: 600.2,
    ascent: 6,
    descent: 91.4,
    maxAltitude: 762,
    minAltitude: 671,
    maxSpeed: 12.97,
    averageSpeed: 6.1,
  },
  track: {
    t: [0, 1, 2],
    latitude: [50.1, 50.1001, 50.1002],
    longitude: [-122.95, -122.9501, -122.9502],
    altitude: [762, 761, 760],
    speed: [0.3, 1.5, 3],
    distance: [0, 1, 3],
  },
  series: {
    gMax: [1.1, 2.3, 1.4],
    audioRms: [-18, -25, -23],
    audioPeak: [-5, -16, -14],
    lean: [-4, -18, -1],
    wind: [0, 10, 0],
    micWet: [0, 0, 0],
  },
  events: {
    airtime: [
      { t: 14.33, duration: 0.66 },
      { t: 49.83, duration: 0.69 },
      { t: 56.05, duration: 0.71 },
      { t: 66.56, duration: 0.2 },
      { t: 69.92, duration: 0.4 },
    ],
    impacts: [
      { t: 30.39, g: 5 },
      { t: 34.11, g: 4.7 },
      { t: 37.46, g: 4.5 },
      { t: 70.42, g: 5.4 },
    ],
    loud: [
      { t: 8.9, db: -3 },
      { t: 29.8, db: -3 },
      { t: 33.8, db: -5 },
      { t: 63, db: -5 },
      { t: 96.3, db: -5 },
    ],
    crashes: [],
  },
  stats: { maxG: 5.43, rawPeakG: 8.7, airtimeTotal: 2.66, airtimeLongest: 0.71, audioPeak: -3 },
  trails: null,
  ...overrides,
});

const segment = (
  start: number,
  end: number,
  name: string,
  difficulty: GoproTrailDifficulty,
  confidence: GoproTrailConfidence,
  distance: number,
  maxSpeed: number,
  alternatives: string[] = [],
): GoproTrailSegmentDto => ({
  kind: GoproTrailSegmentKind.Trail,
  start,
  end,
  name,
  difficulty,
  confidence,
  distance,
  maxSpeed,
  alternatives,
});

/** The trails the server matched to GX012161 (gopro/PART3.md, step 2). */
export const goproTrails = (): GoproTrailSegmentDto[] => {
  const { Blue, Black, Green } = GoproTrailDifficulty;
  const { High, Medium, Low } = GoproTrailConfidence;
  return [
    segment(0.14, 8.51, 'Longhorn', Blue, High, 35.9, 9.57),
    segment(8.51, 29.85, 'Lower A-Line', Black, High, 136.6, 10.79, ['Lower Ez Does It']),
    segment(29.85, 59.16, 'Naughty Hands', Blue, Low, 167.9, 10.73, ['Lower Ez Does It', 'Lower A-Line', 'Hornet']),
    segment(59.16, 67.82, 'Monkey Hands', Black, Low, 80.1, 11.18, ['Hornet']),
    segment(67.82, 75.83, 'Lower Ez Does It', Green, Medium, 64.5, 12.96),
    segment(75.83, 102.44, 'Lower A-Line', Black, High, 115.2, 8.49),
  ];
};

/** A small trail map: a blue and a black trail, an unnamed way without a difficulty and a lift. */
export const goproTrailMap = (): GoproTrailMapDto => ({
  date: '2025-09-01T00:00:00Z',
  source: 'OpenStreetMap contributors (ODbL)',
  ways: [
    {
      id: 1,
      kind: GoproTrailWayKind.Trail,
      type: 'path',
      name: 'Longhorn',
      difficulty: GoproTrailDifficulty.Blue,
      latitude: [50.1, 50.1001],
      longitude: [-122.95, -122.9501],
    },
    {
      id: 2,
      kind: GoproTrailWayKind.Trail,
      type: 'path',
      name: 'Lower A-Line',
      difficulty: GoproTrailDifficulty.Black,
      latitude: [50.1001, 50.1002, 50.1003],
      longitude: [-122.9501, -122.9502, -122.9503],
    },
    {
      id: 3,
      kind: GoproTrailWayKind.Trail,
      type: 'track',
      name: null,
      difficulty: null,
      latitude: [50.1, 50.1002],
      longitude: [-122.951, -122.952],
    },
    {
      id: 4,
      kind: GoproTrailWayKind.Lift,
      type: 'chair_lift',
      name: 'Fitzsimmons Express',
      difficulty: null,
      latitude: [50.11, 50.12],
      longitude: [-122.95, -122.94],
    },
  ],
});

/** Stands in for the video element that VideoNativeViewer attaches to goproManager. */
export class FakePlayer extends EventTarget {
  currentTime = 0;
  duration = 102.2;
  paused = true;

  playTo(seconds: number) {
    this.currentTime = seconds;
    this.dispatchEvent(new Event('timeupdate'));
  }
}

/**
Preloads the public config with the map turned off. The GoPro track map needs MapLibre and map tiles,
which unit tests do not load; it is checked in the dev web instead (gopro/PART2.md, step 3).
*/
export const preloadConfigWithoutMap = () => {
  const config = payload.publicConfig();
  queryClient.setQueryData(getPublicConfigQuery().queryKey, { ...config, map: { ...config.map, enabled: false } });
};
