import GoproActionSections from '#lib/components/gopro/GoproActionSections.svelte';
import GoproSensorSection from '#lib/components/gopro/GoproSensorSection.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { factory } from '#test/unit/factories.ts';
import { FakePlayer, goproData, preloadConfigWithoutMap } from '#test/unit/gopro-data.ts';
import { AssetTypeEnum, type GoproDataDto, type GoproSeriesDto } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

const ASSET_ID = 'asset-1';

const show = async (data: GoproDataDto = goproData()) => {
  const player = new FakePlayer();
  goproManager.attachPlayer(player, ASSET_ID);
  await render(GoproSensorSection, { assetId: ASSET_ID, data, series: data.series as GoproSeriesDto });
  return player;
};

const lane = (kind: string) => [
  ...document.querySelectorAll<HTMLButtonElement>(`[data-gopro-event-lane="${CSS.escape(kind)}"] button`),
];
const marks = (kind: string) => lane(kind).map((button) => button.dataset.mark);
const text = (selector: string) => document.querySelector(selector)?.textContent?.replaceAll(/\s+/g, ' ').trim();

describe('GoproSensorSection', () => {
  beforeEach(() => goproManager.reset());
  afterAll(() => goproManager.reset());

  it('shows speed, altitude and distance at the playback position', async () => {
    const player = await show();

    await expect.element(page.getByText('gopro_sensor_speed', { exact: true })).toBeVisible();
    expect(text('[data-gopro-speed]')).toBe('1');
    expect(text('[data-gopro-altitude]')).toBe('762');

    player.playTo(1);
    await expect.poll(() => text('[data-gopro-speed]')).toBe('5');
    expect(text('[data-gopro-altitude]')).toBe('761');
    await expect.element(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  });

  it('shows the highest and the lowest altitude at the two ends of the altitude bar', async () => {
    await show();

    expect(text('[data-gopro-altitude-max]')).toBe('762');
    expect(text('[data-gopro-altitude-min]')).toBe('671');
    await expect.element(page.getByRole('img', { name: 'gopro_sensor_altitude_label' })).toHaveTextContent('762 671');
  });

  it('counts the events in four tiles, with a mark per event on the timeline', async () => {
    await show();

    await expect.element(page.getByText('gopro_sensor_kind_airtime', { exact: true })).toBeVisible();
    expect(text('[data-gopro-event-tile="airtime"] [data-gopro-event-total]')).toBe('/ 5');
    expect(marks('airtime')).toEqual(['next', 'later', 'later', 'later', 'later']);
    expect(marks('impact')).toHaveLength(4);
    expect(marks('loud')).toHaveLength(5);
    expect(marks('crash')).toHaveLength(0);
    await expect.element(page.getByText('gopro_sensor_no_crash')).toBeVisible();
  });

  it('marks the event happening now', async () => {
    const player = await show();

    player.playTo(14.5);
    await expect.poll(() => marks('airtime')[0]).toBe('live');
    expect(text('[data-gopro-event-tile="airtime"] [data-gopro-event-live]')).toBe('gopro_sensor_in_air');
    expect(text('[data-gopro-event-tile="airtime"] [data-gopro-event-done]')).toBe('1');

    // "Just now" for 3 seconds after landing, then the label goes.
    player.playTo(16);
    await expect.poll(() => text('[data-gopro-event-live]')).toBe('gopro_sensor_just_now');
    player.playTo(18.5);
    await expect.poll(() => document.querySelector('[data-gopro-event-live]')).toBeNull();
  });

  it('jumps to 1.5 seconds before an event', async () => {
    const player = await show();

    await userEvent.click(lane('impact')[1]);
    expect(player.currentTime).toBeCloseTo(32.61);
  });

  it('jumps to the next event of its kind with a click on a tile, again and again', async () => {
    const player = await show();
    // The styles that make this button cover the tile are not loaded here.
    const jumpButton = (kind: string) =>
      document.querySelector<HTMLButtonElement>(
        `[data-gopro-event-tile="${CSS.escape(kind)}"] [data-gopro-event-jump]`,
      );

    // airtime 1 to 3, without waiting for the video to reach them
    for (const start of [14.33, 49.83, 56.05]) {
      await userEvent.click(jumpButton('airtime')!);
      expect(player.currentTime).toBeCloseTo(start - 1.5);
    }

    // another kind goes on from there, and so does the first one after that
    await userEvent.click(jumpButton('impact')!);
    const impact = player.currentTime;
    expect(impact).toBeGreaterThan(54.55);
    await userEvent.click(jumpButton('airtime')!);
    expect(player.currentTime).toBeGreaterThan(impact - 1.5);

    // nothing to jump to: no crashes, or all of them over
    expect(jumpButton('crash')).toBeNull();
    player.playTo(100);
    await expect.poll(() => jumpButton('airtime')).toBeNull();
  });

  it('steps through the events with the previous and next rows', async () => {
    const player = await show();
    player.playTo(20);

    await expect.poll(() => text('[data-gopro-event-row="previous"]')).toContain('gopro_sensor_kind_airtime');
    expect(text('[data-gopro-event-row="next"]')).toContain('gopro_sensor_kind_loud');

    await userEvent.click(page.getByTitle('gopro_sensor_jump_to').last());
    expect(player.currentTime).toBeCloseTo(28.3);
    // The next row moves on to the event after the one just jumped to.
    await expect.poll(() => text('[data-gopro-event-row="next"]')).toContain('gopro_sensor_kind_impact');
  });

  it('lists the other readings', async () => {
    await show();

    await expect.element(page.getByText('gopro_sensor_other')).toBeVisible();
    expect(document.querySelectorAll('[data-gopro-sensor-other] dt')).toHaveLength(5);
  });

  it('leaves out the timeline when nothing happened', async () => {
    await show(goproData({ events: { airtime: [], impacts: [], loud: [], crashes: [] } }));

    await expect.element(page.getByText('gopro_sensor_kind_airtime', { exact: true })).toBeVisible();
    expect(document.querySelector('[data-gopro-event-timeline]')).toBeNull();
  });

  it('leaves out the gauges without a GPS track', async () => {
    await show(goproData({ gps: null, track: null }));

    await expect.element(page.getByText('gopro_sensor_kind_airtime', { exact: true })).toBeVisible();
    expect(document.querySelector('[data-gopro-gauges]')).toBeNull();
  });

  it('says how many possible crashes there are before the video reaches them', async () => {
    const data = goproData();
    await show({ ...data, events: { ...data.events, crashes: [{ t: 50, g: 8.5, speedBefore: 9.99 }] } });

    await expect.element(page.getByText('gopro_sensor_kind_crash', { exact: true })).toBeVisible();
    expect(text('[data-gopro-event-tile="crash"] [data-gopro-event-done]')).toBe('0');
    expect(text('[data-gopro-event-tile="crash"] [data-gopro-event-total]')).toBe('/ 1');
    expect(marks('crash')).toEqual(['next']);
    await expect.element(page.getByText('gopro_sensor_no_crash')).not.toBeInTheDocument();
  });
});

describe('sensor section in Action mode', () => {
  const asset = factory.asset({ type: AssetTypeEnum.Video });

  beforeEach(() => {
    goproManager.reset();
    preloadConfigWithoutMap();
  });

  it('shows the live readings for a video with sensor data', async () => {
    goproManager.toggleSection('sensor');
    await render(GoproActionSections, { asset, data: goproData() });
    await expect.element(page.getByText('gopro_sensor_other')).toBeVisible();
  });

  it('has no body for time-lapse videos or without sensor data', async () => {
    const { unmount } = await render(GoproActionSections, { asset, data: goproData({ timeLapse: true }) });
    await expect.element(page.getByRole('button', { name: /^gopro_section_sensor\b/ })).toBeVisible();
    expect(document.querySelector('[data-gopro-sensor]')).toBeNull();
    await unmount();

    await render(GoproActionSections, { asset, data: goproData({ series: null }) });
    await expect.element(page.getByRole('button', { name: /^gopro_section_sensor\b/ })).toBeVisible();
    expect(document.querySelector('[data-gopro-sensor]')).toBeNull();
  });
});
