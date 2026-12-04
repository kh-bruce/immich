import GoproPlayerMenuItems from '#lib/components/gopro/GoproPlayerMenuItems.svelte';
import GoproVideoTiles from '#lib/components/gopro/GoproVideoTiles.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { FakePlayer, goproData, goproTrails } from '#test/unit/gopro-data.ts';
import type { GoproDataDto } from '@immich/sdk';
import 'media-chrome/menu/media-settings-menu';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

const ASSET_ID = 'asset-1';

const withTrails = () => goproData({ trails: goproTrails() });
const tile = (name: string) => document.querySelector<HTMLElement>(`[data-gopro-tile="${CSS.escape(name)}"]`);
const tiles = () =>
  [...document.querySelectorAll<HTMLElement>('[data-gopro-tile]')].map((item) => item.dataset.goproTile);
const textOf = (element: Element | null) => element?.textContent?.replaceAll(/\s+/g, ' ').trim();
const iconOf = (element: Element | null) => element?.querySelector<SVGElement>('[data-trail-icon]')?.dataset.trailIcon;

const show = async (data: GoproDataDto = withTrails()) => {
  const player = new FakePlayer();
  goproManager.attachPlayer(player, ASSET_ID);
  await render(GoproVideoTiles, { assetId: ASSET_ID, data });
  return player;
};

describe('GoproVideoTiles', () => {
  // The tiles are off by default; these tests turn them all on first.
  beforeEach(() => {
    goproManager.reset();
    goproManager.setTile('trail', true);
    goproManager.setTile('speed', true);
    goproManager.setTile('altitude', true);
  });
  afterAll(() => goproManager.reset());

  it('shows no tile until one is turned on', async () => {
    goproManager.reset();
    await show();
    expect(tiles()).toEqual([]);
  });

  it('shows the trail, the speed and the altitude at the playback position, one under the other', async () => {
    const player = await show();
    expect(tiles()).toEqual(['trail', 'speed', 'altitude']);

    // the track: 0.3, 1.5 and 3 m/s at 762, 761 and 760 m
    player.playTo(1);
    await expect.poll(() => textOf(tile('speed'))).toBe('5 km/h');
    expect(textOf(tile('altitude'))).toBe('761 m');
    expect(textOf(tile('trail'))).toBe('Longhorn');
    expect(iconOf(tile('trail'))).toBe('blue');
    expect(tile('trail')!.dataset.unsure).toBeUndefined();

    player.playTo(10);
    await expect.poll(() => textOf(tile('trail'))).toBe('Lower A-Line');
    expect(iconOf(tile('trail'))).toBe('black');
    expect(textOf(tile('speed'))).toBe('11 km/h');
    expect(textOf(tile('altitude'))).toBe('760 m');
  });

  it('draws an unsure trail with a question mark and a dashed border, as in the design', async () => {
    const player = await show();

    player.playTo(40);
    await expect.poll(() => textOf(tile('trail'))).toBe('gopro_trail_unsure');
    expect(tile('trail')!.dataset.unsure).toBe('');
  });

  it('keeps the trail tile with only a dash on unnamed ways, so the tiles under it stay in place', async () => {
    const trails = goproTrails();
    trails[0] = { ...trails[0], name: null, difficulty: null };
    await show(goproData({ trails }));

    expect(textOf(tile('trail'))).toBe('—');
    expect(iconOf(tile('trail'))).toBe('gap');
    expect(tiles()).toEqual(['trail', 'speed', 'altitude']);
  });

  it('shows only the tiles that are turned on', async () => {
    goproManager.setTile('trail', false);
    goproManager.setTile('altitude', false);
    await show();
    expect(tiles()).toEqual(['speed']);

    goproManager.setTile('altitude', true);
    await expect.poll(tiles).toEqual(['speed', 'altitude']);
  });

  it('has no trail tile without trails', async () => {
    await show(goproData());
    expect(tiles()).toEqual(['speed', 'altitude']);
  });

  it('shows nothing without trails and a GPS track', async () => {
    await show(goproData({ track: null }));
    expect(tiles()).toEqual([]);
  });

  it('sits in the top left corner of the viewer, under the top bar, with the colours for a dark background', async () => {
    await show();

    const root = document.querySelector<HTMLElement>('[data-gopro-tiles]')!;
    expect(root.style.position).toBe('absolute');
    expect(root.style.top).toBe('72px');
    expect(root.style.left).toBe('16px');
    // a long trail name wraps 16 px before the right edge
    expect(root.style.maxWidth).toBe('calc(100% - 32px)');
    expect(root.classList.contains('dark')).toBe(true);
  });
});

describe('GoproPlayerMenuItems', () => {
  beforeEach(() => goproManager.reset());
  afterAll(() => goproManager.reset());

  const items = () =>
    [...document.querySelectorAll<HTMLElement>('[data-gopro-toggle]')].map((item) => item.dataset.goproToggle);
  const item = (name: string) => page.getByRole('menuitemcheckbox', { name });

  // The items are clicked in a real settings menu, which checks and unchecks them.
  const showMenu = async (data: GoproDataDto) => {
    const menu = document.createElement('media-settings-menu');
    document.body.append(menu);
    await render(GoproPlayerMenuItems, { target: menu, props: { data } });
    return menu;
  };

  it('has a checkbox for the trail bar and for each tile the video can show', async () => {
    const menu = await showMenu(withTrails());
    expect(items()).toEqual(['trail-bar', 'tile-trail', 'tile-speed', 'tile-altitude']);
    menu.remove();
  });

  it('leaves out what the video cannot show', async () => {
    const menu = await showMenu(goproData());
    expect(items()).toEqual(['tile-speed', 'tile-altitude']);
    menu.remove();

    const other = await showMenu(goproData({ track: null }));
    expect(items()).toEqual([]);
    other.remove();
  });

  it('turns the trail bar and the tiles off and on', async () => {
    const menu = await showMenu(withTrails());
    await expect.element(item('gopro_trail_bar')).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(item('gopro_trail_bar'));
    await expect.poll(() => goproManager.trailBar).toBe(false);
    await expect.element(item('gopro_trail_bar')).toHaveAttribute('aria-checked', 'false');

    await expect.element(item('gopro_tile_speed')).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(item('gopro_tile_speed'));
    await expect.poll(() => goproManager.tiles.speed).toBe(true);
    expect(goproManager.tiles).toEqual({ trail: false, speed: true, altitude: false });

    await userEvent.click(item('gopro_tile_speed'));
    await userEvent.click(item('gopro_trail_bar'));
    await expect.poll(() => goproManager.tiles.speed).toBe(false);
    await expect.poll(() => goproManager.trailBar).toBe(true);
    menu.remove();
  });

  it('follows the settings', async () => {
    const menu = await showMenu(withTrails());

    goproManager.trailBar = false;
    goproManager.setTile('altitude', true);
    await expect.element(item('gopro_trail_bar')).toHaveAttribute('aria-checked', 'false');
    await expect.element(item('gopro_tile_altitude')).toHaveAttribute('aria-checked', 'true');
    await expect.element(item('gopro_tile_trail')).toHaveAttribute('aria-checked', 'false');
    menu.remove();
  });
});
