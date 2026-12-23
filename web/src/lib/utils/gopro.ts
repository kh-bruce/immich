import type { GoproDataDto } from '@immich/sdk';

// The server sends metres, metres per second and seconds (gopro/PART1.md, step 2).

const MINUS = '−';

/** HiLights are always drawn in Immich's logo yellow, in light and dark mode (gopro/SPEC.md, section 1). */
export const HILIGHT_COLOR = '#ffb400';

/** 620 → "620 m", 1234 → "1.2 km". */
export const formatDistance = (metres: number) =>
  metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;

/** A drop in height, shown as a negative number: 91 → "−91 m". */
export const formatDescent = (metres: number) => {
  const value = Math.round(metres);
  return value === 0 ? '0 m' : `${MINUS}${value} m`;
};

export const toKmh = (metresPerSecond: number) => metresPerSecond * 3.6;

/** Video time: 102.2 → "1:42", 3725 → "1:02:05". */
export const formatClock = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds));
  const s = String(total % 60).padStart(2, '0');
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

export const getTrackSummary = ({ gps }: GoproDataDto) =>
  gps ? `${formatDistance(gps.distance)} · ${formatDescent(gps.descent)}` : undefined;

export const getEventCounts = ({ events }: GoproDataDto) => ({
  airtime: events.airtime.length,
  impacts: events.impacts.length,
  loud: events.loud.length,
  crashes: events.crashes.length,
});

/** Linear interpolation in a series sampled at `times` (sorted); the ends are held. */
export const valueAt = (times: number[], values: number[], time: number) => {
  const count = Math.min(times.length, values.length);
  if (count === 0) {
    return;
  }
  if (time <= times[0]) {
    return values[0];
  }
  if (time >= times[count - 1]) {
    return values[count - 1];
  }
  let low = 0;
  let high = count - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle] <= time) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const span = times[high] - times[low];
  const fraction = span > 0 ? (time - times[low]) / span : 0;
  return values[low] + (values[high] - values[low]) * fraction;
};

/** Speed in km/h at a moment of the video, or undefined without a GPS track. */
export const getSpeedAt = ({ track }: GoproDataDto, time: number) => {
  const speed = track ? valueAt(track.t, track.speed, time) : undefined;
  return speed === undefined ? undefined : toKmh(speed);
};

/** Frame rate with at most 2 decimals and no space, as in the info panel: "59.94fps", "24fps". */
export const formatFps = (fps: number) => `${Number(fps.toFixed(2))}fps`;

/**
The recording ID: the 32-byte MUID box of the file (sent as hex) as 8 little-endian numbers of 8 hex digits.
The first 4 are the same for every file of a camera (they are also the MUID setting in the GPMF); the rest
differ per recording, so the whole box is shown.
*/
export const formatMuid = (hex: string) => {
  const words: string[] = [];
  for (let index = 0; index + 8 <= hex.length; index += 8) {
    const bytes = hex.slice(index, index + 8).match(/../g) ?? [];
    words.push([...bytes].reverse().join('').toUpperCase());
  }
  return words.join('-');
};

const RATIOS: Array<[string, number]> = [
  ['4:3', 4 / 3],
  ['16:9', 16 / 9],
  ['8:7', 8 / 7],
];

/** GoPro's name for a video size: 2704 × 2028 → "2.7K 4:3", 1920 × 1080 → "1080p 16:9". */
export const getResolutionName = (width: number, height: number) => {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  let name = `${short}p`;
  if (long >= 5300) {
    name = '5.3K';
  } else if (long >= 5000) {
    name = '5K';
  } else if (long >= 3800) {
    name = '4K';
  } else if (long >= 2700) {
    name = '2.7K';
  }
  const ratio = RATIOS.find(([, value]) => Math.abs(long / short - value) < 0.02)?.[0];
  return ratio ? `${name} ${ratio}` : name;
};

/** GPS time in UTC to a tenth of a second: "2025-07-15 02:23:46.2". */
export const formatUtc = (milliseconds: number) => new Date(milliseconds).toISOString().slice(0, 21).replace('T', ' ');
