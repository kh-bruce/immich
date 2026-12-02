import GoproHilightList from '#lib/components/gopro/GoproHilightList.svelte';
import GoproHilightMarkers from '#lib/components/gopro/GoproHilightMarkers.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { test } from '#test/unit/fixtures.ts';
import { FakePlayer, goproData } from '#test/unit/gopro-data.ts';
import ComponentHost from '#test/unit/mocks/ComponentHost.svelte';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

const ASSET_ID = 'a9d1c3b0-6f4e-4c47-9d8e-3f1e5b0f2c11';

beforeEach(() => goproManager.reset());
afterAll(() => goproManager.reset());

describe('GoproHilightList', () => {
  it('lists each HiLight with its time and speed, and jumps to it', async () => {
    const player = new FakePlayer();
    goproManager.attachPlayer(player, ASSET_ID);
    await render(GoproHilightList, { assetId: ASSET_ID, data: goproData() });

    const rows = page.getByRole('button', { name: 'gopro_hilight_jump' });
    await expect.element(rows.nth(0)).toHaveTextContent('0:33 11 km/h');
    await expect.element(rows.nth(1)).toHaveTextContent('0:37 11 km/h');
    await expect.element(rows.nth(2)).toHaveTextContent('0:56 11 km/h');

    await userEvent.click(rows.nth(1));
    expect(player.currentTime).toBeCloseTo(37.671, 3);
  });

  it('marks the HiLight that is playing', async () => {
    const player = new FakePlayer();
    goproManager.attachPlayer(player, ASSET_ID);
    await render(GoproHilightList, { assetId: ASSET_ID, data: goproData() });

    player.playTo(34.5);
    const rows = page.getByRole('button', { name: 'gopro_hilight_jump' });
    await expect.element(rows.nth(0)).toHaveAttribute('aria-current', 'time');
    await expect.element(rows.nth(1)).not.toHaveAttribute('aria-current');
  });

  it('leaves the speed out without GPS, and says when there are no HiLights', async () => {
    const { rerender } = await render(GoproHilightList, { assetId: ASSET_ID, data: goproData({ track: null }) });
    await expect.element(page.getByRole('button', { name: 'gopro_hilight_jump' }).first()).toHaveTextContent('0:33');

    await rerender({ assetId: ASSET_ID, data: goproData({ hilights: [] }) });
    await expect.element(page.getByText('gopro_hilight_none')).toBeVisible();
  });
});

describe('GoproHilightMarkers', () => {
  const show = () =>
    render(ComponentHost, { content: GoproHilightMarkers, contentProps: { assetId: ASSET_ID }, client: queryClient });

  test('puts a bookmark at each HiLight and seeks there', async ({ api, settle }) => {
    api.on({ getAssetGopro: () => ({ json: { gopro: goproData() } }) });
    const player = new FakePlayer();
    goproManager.attachPlayer(player, ASSET_ID);

    await show();
    await settle();

    const markers = page.getByRole('button', { name: 'gopro_hilight_jump' });
    await expect.element(markers.nth(2)).toBeVisible();
    expect(markers.elements()).toHaveLength(3);
    expect(Number(markers.elements()[0].style.left.replace('%', ''))).toBeCloseTo((33.933 / 102.2) * 100, 3);

    await userEvent.click(markers.nth(2));
    expect(player.currentTime).toBeCloseTo(56.783, 3);
  });

  test('shows nothing for a video without GoPro data', async ({ api, settle }) => {
    api.on({ getAssetGopro: () => ({ json: { gopro: null } }) });

    await show();
    await settle();

    expect(page.getByRole('button').elements()).toHaveLength(0);
  });
});
