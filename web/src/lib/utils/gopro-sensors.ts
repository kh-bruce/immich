import { formatClock } from '#lib/utils/gopro.ts';
import type { GoproDataDto, GoproSeriesDto } from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

// The sensor events section of Action mode, layout A "live gauges" (gopro/SPEC.md, section 3).

const MINUS = '−';

/** Jumping to an event lands this many seconds before it, so you see it happen (gopro/SPEC.md, section 3). */
export const EVENT_LEAD_SECONDS = 1.5;
/** After an event ends, its tile marks it as "just now" for this long. */
const RECENT_SECONDS = 3;
/** The speed gauge is split into this many segments. */
export const SPEED_SEGMENTS = 25;

export type GoproEventKind = 'airtime' | 'impact' | 'loud' | 'crash';

export type GoproEvent = {
  kind: GoproEventKind;
  /** Counted from 1 within its kind. */
  index: number;
  /** Seconds from the start of the video. */
  t: number;
  /** Landing for airtime; the other events are a single moment. */
  end: number;
  /** Seconds in the air, g of the impact or crash, or dBFS of the loud moment. */
  value: number;
};

export type GoproEventLists = Record<GoproEventKind, GoproEvent[]>;

export const EVENT_KINDS: GoproEventKind[] = ['airtime', 'impact', 'loud', 'crash'];

const numbered = (kind: GoproEventKind, items: Array<{ t: number; end: number; value: number }>) =>
  [...items].sort((a, b) => a.t - b.t).map((item, index): GoproEvent => ({ kind, index: index + 1, ...item }));

export const getEventLists = ({ events }: GoproDataDto): GoproEventLists => ({
  airtime: numbered(
    'airtime',
    events.airtime.map(({ t, duration }) => ({ t, end: t + duration, value: duration })),
  ),
  impact: numbered(
    'impact',
    events.impacts.map(({ t, g }) => ({ t, end: t, value: g })),
  ),
  loud: numbered(
    'loud',
    events.loud.map(({ t, db }) => ({ t, end: t, value: db })),
  ),
  crash: numbered(
    'crash',
    events.crashes.map(({ t, g }) => ({ t, end: t, value: g })),
  ),
});

export type MarkState = 'live' | 'done' | 'next' | 'later';

/**
Where playback is among the events of one tile: how many have happened, the one happening or just over
(`live`, with `inProgress` while in the air), the next one, and the state of each mark on the timeline.
*/
export const getTileState = (events: GoproEvent[], time: number) => {
  let live = -1;
  let inProgress = false;
  for (const [index, event] of events.entries()) {
    if (time >= event.t && time <= event.end) {
      live = index;
      inProgress = true;
    } else if (!inProgress && time > event.end && time - event.end < RECENT_SECONDS) {
      live = index;
    }
  }
  const next = events.findIndex((event) => event.t > time);
  const states = events.map((event, index): MarkState => {
    if (index === live) {
      return 'live';
    }
    if (event.t <= time) {
      return 'done';
    }
    return index === next ? 'next' : 'later';
  });
  return {
    done: events.filter((event) => event.t <= time).length,
    live: live === -1 ? undefined : events[live],
    inProgress,
    next: next === -1 ? undefined : events[next],
    states,
  };
};

/**
The marks of one lane of the timeline. Each is a button that reaches halfway to the marks beside it, so together
they fill the lane and a click finds the nearest event, however close the events are. `left` and `width` are in
percent of the lane, `position` is where the event is within its button.
*/
export const getEventMarks = (events: GoproEvent[], time: number, duration: number) => {
  if (duration <= 0) {
    return [];
  }
  const { states } = getTileState(events, time);
  const at = events.map((event) => Math.min(100, Math.max(0, (event.t / duration) * 100)));
  return events.map((event, index) => {
    const left = index === 0 ? 0 : (at[index - 1] + at[index]) / 2;
    const right = index === events.length - 1 ? 100 : (at[index] + at[index + 1]) / 2;
    const width = right - left;
    return { event, state: states[index], left, width, position: width > 0 ? ((at[index] - left) / width) * 100 : 50 };
  });
};

/**
The first of `events` after `time`. `jumpedTo` is the time of the event last jumped to: right after a jump the
video sits EVENT_LEAD_SECONDS before that event, and "next" would point at it again, so until it is reached,
"next" is the first event after it.
*/
export const getNextEvent = (events: GoproEvent[], time: number, jumpedTo?: number) => {
  const waiting = jumpedTo !== undefined && time < jumpedTo && time >= jumpedTo - EVENT_LEAD_SECONDS - 0.5;
  const after = waiting ? jumpedTo : time;
  return events.find((event) => event.t > after);
};

/** The events just before and after `time`, of all kinds. For `jumpedTo` see getNextEvent. */
export const getNeighbours = (lists: GoproEventLists, time: number, jumpedTo?: number) => {
  const all = EVENT_KINDS.flatMap((kind) => lists[kind]).sort((a, b) => a.t - b.t);
  let previous: GoproEvent | undefined;
  for (const event of all) {
    if (event.t <= time) {
      previous = event;
    }
  }
  return { previous, next: getNextEvent(all, time, jumpedTo) };
};

/** The per-second sensor value at a moment of the video, or null when there is none. */
export const getSeriesValue = (series: GoproSeriesDto, key: keyof GoproSeriesDto, time: number) => {
  const values = series[key];
  if (values.length === 0) {
    return null;
  }
  return values[Math.min(values.length - 1, Math.max(0, Math.floor(time)))] ?? null;
};

/** Top of the speed gauge: the top speed rounded up to 10 km/h, so the gauge is nearly full at the top speed. */
export const getSpeedScale = (maxKmh: number) => Math.max(10, Math.ceil(maxKmh / 10) * 10);

/** A level in dBFS with a real minus sign: −3 → "−3 dB". */
export const formatDb = (db: number) => `${db < 0 ? MINUS : ''}${Math.abs(Math.round(db))} dB`;

// Under a minute in seconds, longer as a clock ("1:05"), which fits next to the time in a tile.
const formatWait = ($t: MessageFormatter, seconds: number) => {
  const total = Math.max(1, Math.ceil(seconds));
  return total < 60 ? $t('gopro_sensor_seconds', { values: { count: total } }) : formatClock(total);
};

/** "3 秒後", "1:05後" */
export const formatIn = ($t: MessageFormatter, seconds: number) =>
  $t('gopro_sensor_in', { values: { duration: formatWait($t, seconds) } });

/** "剛剛", "3 秒前" */
export const formatAgo = ($t: MessageFormatter, seconds: number) =>
  seconds < 1 ? $t('gopro_sensor_just_now') : $t('gopro_sensor_ago', { values: { duration: formatWait($t, seconds) } });

/** The detail of an event, as under its tile: "在空中 0.66 秒", "力道 5.0 G", "音量 −3 dB", "摔車了". */
export const getEventDetail = ($t: MessageFormatter, event: GoproEvent) => {
  switch (event.kind) {
    case 'airtime': {
      return $t('gopro_sensor_airtime_detail', { values: { seconds: event.value.toFixed(2) } });
    }
    case 'impact': {
      return $t('gopro_sensor_impact_detail', { values: { g: event.value.toFixed(1) } });
    }
    case 'loud': {
      return $t('gopro_sensor_loud_detail', { values: { db: formatDb(event.value) } });
    }
    case 'crash': {
      return $t('gopro_sensor_kind_crash');
    }
  }
};

const KIND_NAMES = {
  airtime: 'gopro_sensor_kind_airtime',
  impact: 'gopro_sensor_kind_impact',
  loud: 'gopro_sensor_kind_loud',
  crash: 'gopro_sensor_kind_crash',
} as const;

/** One line for the previous and next rows: "跳起來 · 第 2 次 · 0.69 秒", "摔車了 · 第 1 次". */
export const getEventLine = ($t: MessageFormatter, event: GoproEvent) => {
  const parts = [$t(KIND_NAMES[event.kind]), $t('gopro_sensor_nth', { values: { index: event.index } })];
  switch (event.kind) {
    case 'airtime': {
      parts.push($t('gopro_sensor_seconds', { values: { count: event.value.toFixed(2) } }));
      break;
    }
    case 'impact': {
      parts.push(`${event.value.toFixed(1)} G`);
      break;
    }
    case 'loud': {
      parts.push(formatDb(event.value));
      break;
    }
    case 'crash': {
      break;
    }
  }
  return parts.join(' · ');
};

/** The name of a tile or a mark on the timeline, as a button: "跳起來 · 第 2 次，0:49（點一下跳過去）". */
export const getEventButtonLabel = ($t: MessageFormatter, event: GoproEvent) =>
  $t('gopro_sensor_jump_event', { values: { event: getEventLine($t, event), time: formatClock(event.t) } });

const DANGER = {
  icon: 'text-danger',
  soft: 'border-danger-200 bg-danger-50 text-danger-900',
};

/**
Tailwind classes per kind for the icon and the marks, and a soft fill for the label of what is happening now.
Immich's success and danger scales turn over in dark mode; pink has no Immich colour, so it says `dark:` itself.
*/
export const EVENT_COLORS: Record<GoproEventKind, { icon: string; soft: string }> = {
  airtime: {
    icon: 'text-success',
    soft: 'border-success-200 bg-success-50 text-success-900',
  },
  impact: DANGER,
  loud: {
    icon: 'text-pink-600 dark:text-pink-400',
    soft: 'border-pink-200 bg-pink-50 text-pink-900 dark:border-pink-900 dark:bg-pink-950 dark:text-pink-200',
  },
  crash: DANGER,
};
