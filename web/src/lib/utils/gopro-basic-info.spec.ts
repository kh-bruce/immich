import { formatLocalTime, getBasicInfo, getBasicSummary } from '#lib/utils/gopro-basic-info.ts';
import { factory } from '#test/unit/factories.ts';
import { goproData } from '#test/unit/gopro-data.ts';
import { AssetTypeEnum, type AssetResponseDto } from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

// Shows the key, and the values when there are any, so the tests can see what was asked for.
const $t = ((id: string, options?: { values?: Record<string, unknown> }) =>
  options?.values ? `${id}${JSON.stringify(options.values)}` : id) as MessageFormatter;

const asset = (overrides: Partial<AssetResponseDto> = {}) =>
  factory.asset({
    type: AssetTypeEnum.Video,
    originalFileName: 'GX012161.MP4',
    width: 2028,
    height: 2704,
    exifInfo: { timeZone: 'America/Vancouver', fps: 59.9401 },
    ...overrides,
  });

// The factory fills in the EXIF size and zone unless they are cleared.
const noSize = {
  width: null,
  height: null,
  exifInfo: { exifImageWidth: null, exifImageHeight: null, timeZone: null, fps: null },
};

// GX012161 (gopro/PART1.md)
const settings = {
  VFOV: 'W',
  ZFOV: 138.40023803710938,
  EISE: 'Y',
  EISA: 'HS EIS',
  HLVL: 'N',
  PRTN: 'Y',
  PTWB: '5000K',
  PIMN: 100,
  PIMX: 1600,
  PTEV: '-0.5',
  PTSH: 'MED',
  PTCL: 'GOPRO',
  EXPT: 'AUTO',
  OREN: 'L',
};

const rows = (groups: ReturnType<typeof getBasicInfo>, title: string) =>
  Object.fromEntries(groups.find((group) => group.title === title)!.rows.map((row) => [row.label, row.value]));

describe('gopro basic info', () => {
  it('summarises the camera, size and lens', () => {
    expect(getBasicSummary($t, goproData({ settings }), asset())).toBe('HERO9 Black · 2.7K · gopro_fov_wide');
    expect(getBasicSummary($t, goproData({ settings: {} }), asset({ ...noSize }))).toBe('HERO9 Black');
  });

  it('lists the shooting settings of GX012161', () => {
    const groups = getBasicInfo($t, goproData({ settings }), asset());
    expect(rows(groups, 'gopro_basic_shooting')).toEqual({
      gopro_setting_resolution: '2.7K 4:3 (2704 × 2028)',
      gopro_setting_frame_rate: '59.94fps',
      gopro_setting_fov: 'gopro_fov_wide (138.4°)',
      gopro_setting_stabilization: 'HyperSmooth gopro_on',
      gopro_setting_horizon: 'gopro_off',
      gopro_setting_protune: 'gopro_on',
      gopro_setting_white_balance: '5000K',
      gopro_setting_iso: '100–1600',
      gopro_setting_ev: '−0.5',
      gopro_setting_sharpness: 'gopro_level_medium',
      gopro_setting_color: 'GoPro',
      gopro_setting_shutter: 'gopro_auto',
      gopro_setting_orientation: 'gopro_orientation_portrait',
    });
  });

  it('names the other setting values found in the library', () => {
    const boost = getBasicInfo(
      $t,
      goproData({ settings: { EISE: 'Y', EISA: 'HS Boost', PTEV: '+1.0', PTWB: 'AUTO', OREN: 'D', PTSH: 'HIGH' } }),
      asset(),
    );
    expect(rows(boost, 'gopro_basic_shooting')).toMatchObject({
      gopro_setting_stabilization: 'HyperSmooth Boost gopro_on',
      gopro_setting_ev: '+1',
      gopro_setting_white_balance: 'gopro_auto',
      gopro_setting_orientation: 'gopro_orientation_upside_down',
      gopro_setting_sharpness: 'gopro_level_high',
    });

    const off = getBasicInfo($t, goproData({ settings: { EISE: 'N', EISA: 'N/A', PTEV: '0.0' } }), asset());
    expect(rows(off, 'gopro_basic_shooting')).toMatchObject({
      gopro_setting_stabilization: 'gopro_off',
      gopro_setting_ev: '0',
    });
  });

  it('shows the camera, recording ID and GPS time', () => {
    const groups = getBasicInfo($t, goproData({ settings }), asset());
    expect(rows(groups, 'gopro_basic_camera')).toEqual({
      gopro_camera_model: 'GoPro HERO9 Black',
      gopro_camera_serial: 'C3440000000000',
      gopro_camera_firmware: 'HD9.01.01.72.00',
    });
    expect(rows(groups, 'gopro_basic_video_id')).toEqual({
      gopro_media_id: '33221100-77665544-BBAA9988-FFEEDDCC-04030201-08070605-00000A09-00000000',
    });
    expect(rows(groups, 'gopro_basic_gps_time')).toEqual({
      gopro_gps_start: '2025-07-15 02:23:48.2',
      gopro_gps_local: '2025-07-14 19:23:48 (GMT-07:00)',
      gopro_gps_end: '2025-07-15 02:25:30.7',
    });
  });

  it('leaves out what the file does not have', () => {
    const groups = getBasicInfo(
      $t,
      goproData({ settings: {}, muid: null, gpsTime: null, camera: { model: null, serial: null, firmware: null } }),
      asset({ originalFileName: 'video.mp4', ...noSize }),
    );
    expect(groups).toEqual([]);
  });

  it('formats local time in fixed offsets too, and skips an unknown zone', () => {
    expect(formatLocalTime(1_752_546_228_231, 'UTC-7')).toBe('2025-07-14 19:23:48 (GMT-07:00)');
    expect(formatLocalTime(1_752_546_228_231, null)).toBeUndefined();
    expect(formatLocalTime(1_752_546_228_231, 'Not/AZone')).toBeUndefined();
  });
});
