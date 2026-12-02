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
});
