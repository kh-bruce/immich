import GoproTrackPanel from '#lib/components/gopro/GoproTrackPanel.svelte';
import GoproTrackSection from '#lib/components/gopro/GoproTrackSection.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { FakePlayer, goproData, preloadConfigWithoutMap } from '#test/unit/gopro-data.ts';
import ComponentHost from '#test/unit/mocks/ComponentHost.svelte';
import { AssetTypeEnum, type AssetResponseDto, type GoproGpsSummaryDto, type GoproTrackDto } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

const ASSET_ID = 'asset-1';

describe('GoproTrackSection', () => {
  beforeEach(() => {
    goproManager.reset();
    preloadConfigWithoutMap();
  });
  afterAll(() => goproManager.reset());

  const show = () => {
    const { track, gps } = goproData();
    return render(GoproTrackSection, {
      assetId: ASSET_ID,
      track: track as GoproTrackDto,
      gps: gps as GoproGpsSummaryDto,
      trails: null,
    });
  };

  it('shows distance, descent, top and average speed', async () => {
    await show();

    const values = page.getByRole('definition');
    expect(values.elements().map((element) => element.textContent)).toEqual(['600 m', '−91 m', '46.7 km/h', '22 km/h']);
    await expect.element(page.getByRole('term').first()).toHaveTextContent('gopro_track_distance');
  });

  it('leaves the map out when maps are turned off', async () => {
    await show();

    await expect.element(page.getByRole('region', { name: 'gopro_track_map' })).not.toBeInTheDocument();
    await expect.element(page.getByRole('img', { name: 'gopro_elevation_profile_label' })).toBeVisible();
  });

  it('follows the video in the elevation profile', async () => {
    const player = new FakePlayer();
    goproManager.attachPlayer(player, ASSET_ID);
    await show();

    const now = page.getByText(/^\d+:\d\d · \d+ m$/);
    const cursor = () => document.querySelector<HTMLElement>('[data-gopro-elevation-cursor]');
    await expect.element(now).toHaveTextContent('0:00 · 762 m');
    await expect.element(page.getByText('671 m')).toBeVisible();
    expect(cursor()?.style.left).toBe('0%');

    player.playTo(1);
    await expect.element(now).toHaveTextContent('0:01 · 761 m');
    expect(cursor()?.style.left).toBe('50%');
  });
});

describe('GoproTrackPanel', () => {
  beforeEach(() => goproManager.reset());
  afterAll(() => goproManager.reset());

  const show = async (asset: AssetResponseDto) => {
    const onTrackChange = vi.fn();
    preloadConfigWithoutMap();
    await render(ComponentHost, {
      content: GoproTrackPanel,
      contentProps: { asset, onTrackChange },
      client: queryClient,
    });
    return onTrackChange;
  };

  const video = () => factory.asset({ type: AssetTypeEnum.Video });

  test('shows the track and opens Action mode', async ({ api, settle }) => {
    api.on({ getAssetGopro: () => ({ json: { gopro: goproData() } }) });

    const onTrackChange = await show(video());
    await settle();

    await expect.element(page.getByText('gopro_track_title')).toBeVisible();
    await expect.element(page.getByText('600 m · −91 m')).toBeVisible();
    await expect.element(page.getByText('gopro_open_action_mode_hint')).toBeVisible();
    expect(onTrackChange).toHaveBeenLastCalledWith(true);

    await userEvent.click(page.getByRole('button', { name: 'gopro_open_action_mode' }));
    expect(goproManager.actionMode).toBe(true);
  });

  test('shows nothing for a GoPro video without a GPS track', async ({ api, settle }) => {
    api.on({ getAssetGopro: () => ({ json: { gopro: goproData({ gps: null, track: null }) } }) });

    const onTrackChange = await show(video());
    await settle();

    await expect.element(page.getByText('gopro_track_title')).not.toBeInTheDocument();
    expect(onTrackChange).toHaveBeenLastCalledWith(false);
  });

  test('shows nothing for a video without GoPro data', async ({ api, settle }) => {
    api.on({ getAssetGopro: () => ({ json: { gopro: null } }) });

    const onTrackChange = await show(video());
    await settle();

    await expect.element(page.getByText('gopro_track_title')).not.toBeInTheDocument();
    expect(onTrackChange).toHaveBeenLastCalledWith(false);
  });

  test('does not ask the server about photos', async ({ api, settle }) => {
    const onTrackChange = await show(factory.asset({ type: AssetTypeEnum.Image }));
    await settle();

    expect(api.getAssetGopro).not.toHaveBeenCalled();
    expect(onTrackChange).toHaveBeenLastCalledWith(false);
  });
});
