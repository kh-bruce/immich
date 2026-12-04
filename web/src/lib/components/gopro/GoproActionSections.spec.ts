import GoproActionSections from '#lib/components/gopro/GoproActionSections.svelte';
import GoproActionToggle from '#lib/components/gopro/GoproActionToggle.svelte';
import GoproUnsupportedNotice from '#lib/components/gopro/GoproUnsupportedNotice.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { goproData, preloadConfigWithoutMap } from '#test/unit/gopro-data.ts';
import ComponentHost from '#test/unit/mocks/ComponentHost.svelte';
import { AssetTypeEnum } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

const asset = factory.asset({ type: AssetTypeEnum.Video, originalFileName: 'GX012161.MP4', width: 2028, height: 2704 });

// A section header is named by its title followed by its summary.
const header = (title: string) => page.getByRole('button', { name: new RegExp(String.raw`^${title}\b`) });

describe('GoproActionSections', () => {
  beforeEach(() => {
    goproManager.reset();
    preloadConfigWithoutMap();
  });
  afterAll(() => goproManager.reset());

  it('shows the four sections, with only HiLight open', async () => {
    await render(GoproActionSections, { asset, data: goproData() });

    await expect.element(header('gopro_section_basic')).toHaveAttribute('aria-expanded', 'false');
    await expect.element(header('gopro_section_hilight')).toHaveAttribute('aria-expanded', 'true');
    await expect.element(header('gopro_section_track')).toHaveAttribute('aria-expanded', 'false');
    await expect.element(header('gopro_section_sensor')).toHaveAttribute('aria-expanded', 'false');
  });

  it('puts HiLight above the track', async () => {
    const { container } = await render(GoproActionSections, { asset, data: goproData() });

    const keys = [...container.querySelectorAll('[data-gopro-section]')].map((section) =>
      section.getAttribute('data-gopro-section'),
    );
    expect(keys).toEqual(['basic', 'hilight', 'track', 'sensor']);
  });

  it('summarises each section in its header', async () => {
    await render(GoproActionSections, { asset, data: goproData() });

    await expect
      .element(header('gopro_section_basic'))
      .toHaveTextContent('gopro_section_basic HERO9 Black · 2.7K · gopro_fov_wide');
    await expect.element(header('gopro_section_track')).toHaveTextContent('gopro_section_track 600 m · −91 m');
    await expect
      .element(header('gopro_section_hilight'))
      .toHaveTextContent('gopro_section_hilight gopro_hilight_count');
    await expect.element(header('gopro_section_sensor')).toHaveTextContent('gopro_section_sensor gopro_sensor_summary');
  });

  it('says when there is no GPS track or no sensor data', async () => {
    await render(GoproActionSections, { asset, data: goproData({ gps: null, track: null, series: null }) });

    await expect.element(header('gopro_section_track')).toHaveTextContent('gopro_section_track gopro_no_gps_track');
    await expect.element(header('gopro_section_sensor')).toHaveTextContent('gopro_section_sensor gopro_no_sensor_data');
    await expect.element(page.getByText('gopro_track_distance')).not.toBeInTheDocument();
  });

  it('shows the track figures and the elevation profile in the track section', async () => {
    goproManager.toggleSection('track');
    await render(GoproActionSections, { asset, data: goproData() });

    await expect.element(page.getByText('gopro_track_distance')).toBeVisible();
    await expect.element(page.getByRole('img', { name: 'gopro_elevation_profile_label' })).toBeVisible();
  });

  it('marks time-lapse videos in the sensor header', async () => {
    await render(GoproActionSections, { asset, data: goproData({ timeLapse: true }) });

    await expect.element(header('gopro_section_sensor')).toHaveTextContent('gopro_section_sensor gopro_time_lapse');
  });

  it('lists the HiLights in their section', async () => {
    await render(GoproActionSections, { asset, data: goproData() });

    expect(page.getByRole('button', { name: 'gopro_hilight_jump' }).elements()).toHaveLength(3);
  });

  it('collapses and expands a section', async () => {
    await render(GoproActionSections, { asset, data: goproData() });

    await userEvent.click(header('gopro_section_hilight'));
    await expect.element(header('gopro_section_hilight')).toHaveAttribute('aria-expanded', 'false');
    expect(goproManager.isOpen('hilight')).toBe(false);

    await userEvent.click(header('gopro_section_basic'));
    await expect.element(header('gopro_section_basic')).toHaveAttribute('aria-expanded', 'true');
    await expect.element(page.getByText('gopro_basic_shooting')).toBeVisible();
    await expect
      .element(page.getByText('33221100-77665544-BBAA9988-FFEEDDCC-04030201-08070605-00000A09-00000000'))
      .toBeVisible();
  });
});

describe('GoproUnsupportedNotice', () => {
  it('says the item does not support Action mode, and nothing more', async () => {
    await render(GoproUnsupportedNotice);
    await expect.element(page.getByRole('status')).toHaveTextContent('gopro_unsupported');
  });
});

describe('GoproActionToggle', () => {
  beforeEach(() => goproManager.reset());
  afterAll(() => goproManager.reset());

  it('turns Action mode on and off', async () => {
    await render(ComponentHost, { content: GoproActionToggle, contentProps: {}, client: queryClient });
    const toggle = page.getByRole('button', { name: 'gopro_action_mode' });

    await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(goproManager.actionMode).toBe(true);
    await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(toggle);
    expect(goproManager.actionMode).toBe(false);
  });
});
