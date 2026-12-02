import { formatFps, formatMuid, formatUtc, getResolutionName } from '#lib/utils/gopro.ts';
import type { AssetResponseDto, GoproDataDto } from '@immich/sdk';
import { DateTime } from 'luxon';
import type { MessageFormatter, Translations } from 'svelte-i18n';

// The "basic info" section of Action mode (gopro/SPEC.md, section 3): shooting settings, camera, video ID and GPS time.
// Settings come from the GPMF keys of the file (gopro/PART1.md, step 2); a row is left out when its key is missing.

// A wide row puts its value on a line of its own, for long IDs.
export type InfoRow = { label: string; value: string; wide?: boolean };
export type InfoGroup = { title: string; rows: InfoRow[] };

type Settings = GoproDataDto['settings'];

const MINUS = '−';

const text = (settings: Settings, key: string) => {
  const value = settings[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
};

const number = (settings: Settings, key: string) => {
  const value = settings[key];
  return typeof value === 'number' ? value : undefined;
};

// The translated name of a setting code, or the code itself when there is no name for it.
const nameOf = ($t: MessageFormatter, names: Record<string, Translations>, code: string) => {
  const key = names[code] as Translations | undefined;
  return key ? $t(key) : code;
};

const FOV: Record<string, Translations> = {
  W: 'gopro_fov_wide',
  L: 'gopro_fov_linear',
  S: 'gopro_fov_superview',
  N: 'gopro_fov_narrow',
  H: 'gopro_fov_hyperview',
};

/** Lens name, e.g. "Wide"; undefined when the file does not say. */
export const getFovName = ($t: MessageFormatter, settings: Settings) => {
  const code = text(settings, 'VFOV');
  if (!code) {
    return;
  }
  return nameOf($t, FOV, code);
};

const getAssetSize = (asset: AssetResponseDto) => {
  const width = asset.width ?? asset.exifInfo?.exifImageWidth;
  const height = asset.height ?? asset.exifInfo?.exifImageHeight;
  return width && height ? { width, height } : undefined;
};

/** Header summary of the section: "HERO9 Black · 2.7K · Wide". */
export const getBasicSummary = ($t: MessageFormatter, data: GoproDataDto, asset: AssetResponseDto) => {
  const size = getAssetSize(asset);
  const parts = [
    data.camera.model,
    size ? getResolutionName(size.width, size.height).split(' ', 1)[0] : undefined,
    getFovName($t, data.settings),
  ];
  return parts.filter(Boolean).join(' · ') || undefined;
};

const onOff = ($t: MessageFormatter, value: string | undefined) => {
  if (value === 'Y') {
    return $t('gopro_on');
  }
  if (value === 'N') {
    return $t('gopro_off');
  }
  return value;
};

const LEVEL: Record<string, Translations> = {
  HIGH: 'gopro_level_high',
  MED: 'gopro_level_medium',
  LOW: 'gopro_level_low',
};
const WHITE_BALANCE: Record<string, Translations> = { AUTO: 'gopro_auto', NATIVE: 'gopro_native' };
const COLOR: Record<string, string> = { GOPRO: 'GoPro', FLAT: 'Flat', NATURAL: 'Natural', VIBRANT: 'Vibrant' };
const ORIENTATION: Record<string, Translations> = {
  U: 'gopro_orientation_landscape',
  D: 'gopro_orientation_upside_down',
  L: 'gopro_orientation_portrait',
  R: 'gopro_orientation_portrait',
};

const getStabilization = ($t: MessageFormatter, settings: Settings) => {
  const enabled = text(settings, 'EISE');
  if (enabled === 'N') {
    return $t('gopro_off');
  }
  const mode = text(settings, 'EISA');
  if (!mode || mode === 'N/A') {
    return onOff($t, enabled);
  }
  // "HS EIS" is plain HyperSmooth; "HS Boost", "HS High" add a level.
  const name = mode.startsWith('HS ') ? `HyperSmooth${mode === 'HS EIS' ? '' : ` ${mode.slice(3)}`}` : mode;
  return `${name} ${$t('gopro_on')}`;
};

/** "-0.5" → "−0.5", "+1.0" → "+1", "0.0" → "0". */
const formatEv = (value: string) => {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    return value;
  }
  if (parsed === 0) {
    return '0';
  }
  return `${parsed < 0 ? MINUS : '+'}${Math.abs(parsed)}`;
};

const getResolution = (asset: AssetResponseDto) => {
  const size = getAssetSize(asset);
  if (!size) {
    return;
  }
  const long = Math.max(size.width, size.height);
  const short = Math.min(size.width, size.height);
  return `${getResolutionName(long, short)} (${long} × ${short})`;
};

const getIso = (settings: Settings) => {
  const min = number(settings, 'PIMN');
  const max = number(settings, 'PIMX');
  if (min && max && min !== max) {
    return `${min}–${max}`;
  }
  const iso = max ?? min;
  return iso === undefined ? undefined : String(iso);
};

const getShootingRows = ($t: MessageFormatter, data: GoproDataDto, asset: AssetResponseDto) => {
  const settings = data.settings;
  const fov = getFovName($t, settings);
  const degrees = number(settings, 'ZFOV');
  const whiteBalance = text(settings, 'PTWB');
  const ev = text(settings, 'PTEV');
  const sharpness = text(settings, 'PTSH');
  const color = text(settings, 'PTCL');
  const shutter = text(settings, 'EXPT');
  const orientation = text(settings, 'OREN');

  const rows: Array<[Translations, string | undefined]> = [
    ['gopro_setting_resolution', getResolution(asset)],
    ['gopro_setting_frame_rate', asset.exifInfo?.fps ? formatFps(asset.exifInfo.fps) : undefined],
    ['gopro_setting_fov', fov && degrees ? `${fov} (${degrees.toFixed(1)}°)` : fov],
    ['gopro_setting_stabilization', getStabilization($t, settings)],
    ['gopro_setting_horizon', onOff($t, text(settings, 'HLVL'))],
    ['gopro_setting_protune', onOff($t, text(settings, 'PRTN'))],
    ['gopro_setting_white_balance', whiteBalance && nameOf($t, WHITE_BALANCE, whiteBalance)],
    ['gopro_setting_iso', getIso(settings)],
    ['gopro_setting_ev', ev && formatEv(ev)],
    ['gopro_setting_sharpness', sharpness && nameOf($t, LEVEL, sharpness)],
    ['gopro_setting_color', color && (COLOR[color] ?? color)],
    ['gopro_setting_shutter', shutter === 'AUTO' ? $t('gopro_auto') : shutter],
    ['gopro_setting_orientation', orientation && nameOf($t, ORIENTATION, orientation)],
  ];

  return rows
    .filter((row): row is [Translations, string] => !!row[1])
    .map(([label, value]) => ({ label: $t(label), value }));
};

const getCameraRows = ($t: MessageFormatter, { camera }: GoproDataDto) => {
  const model = camera.model && (camera.model.startsWith('GoPro') ? camera.model : `GoPro ${camera.model}`);
  const rows: Array<[Translations, string | null]> = [
    ['gopro_camera_model', model],
    ['gopro_camera_serial', camera.serial],
    ['gopro_camera_firmware', camera.firmware],
  ];
  return rows
    .filter((row): row is [Translations, string] => !!row[1])
    .map(([label, value]) => ({ label: $t(label), value }));
};

const getVideoIdRows = ($t: MessageFormatter, { muid }: GoproDataDto): InfoRow[] =>
  muid ? [{ label: $t('gopro_media_id'), value: formatMuid(muid), wide: true }] : [];

/** "2025-07-14 19:23:46 (GMT-07:00)" in the time zone the asset was shot in. */
export const formatLocalTime = (milliseconds: number, timeZone: string | null | undefined) => {
  if (!timeZone) {
    return;
  }
  const local = DateTime.fromMillis(milliseconds, { zone: timeZone });
  return local.isValid ? `${local.toFormat('yyyy-MM-dd HH:mm:ss')} (GMT${local.toFormat('ZZ')})` : undefined;
};

const getGpsTimeRows = ($t: MessageFormatter, { gpsTime }: GoproDataDto, asset: AssetResponseDto) => {
  if (!gpsTime) {
    return [];
  }
  const rows: InfoRow[] = [{ label: $t('gopro_gps_start'), value: formatUtc(gpsTime.start) }];
  const local = formatLocalTime(gpsTime.start, asset.exifInfo?.timeZone);
  if (local) {
    rows.push({ label: $t('gopro_gps_local'), value: local });
  }
  rows.push({ label: $t('gopro_gps_end'), value: formatUtc(gpsTime.end) });
  return rows;
};

export const getBasicInfo = ($t: MessageFormatter, data: GoproDataDto, asset: AssetResponseDto): InfoGroup[] =>
  [
    { title: $t('gopro_basic_shooting'), rows: getShootingRows($t, data, asset) },
    { title: $t('gopro_basic_camera'), rows: getCameraRows($t, data) },
    { title: $t('gopro_basic_video_id'), rows: getVideoIdRows($t, data) },
    { title: $t('gopro_basic_gps_time'), rows: getGpsTimeRows($t, data, asset) },
  ].filter((group) => group.rows.length > 0);
