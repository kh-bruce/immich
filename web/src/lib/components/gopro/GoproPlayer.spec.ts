import VideoNativeViewer from '#lib/components/asset-viewer/VideoNativeViewer.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { goproData, goproTrails, preloadConfigWithoutMap } from '#test/unit/gopro-data.ts';
import ComponentHost from '#test/unit/mocks/ComponentHost.svelte';
import { AssetTypeEnum } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';

// The GoPro parts of Immich's video player (gopro/PART3.md, steps 4.5 and 4.6), in the real player.

const toggles = () =>
  [...document.querySelectorAll<HTMLElement>('media-settings-menu [data-gopro-toggle]')].map(
    (item) => item.dataset.goproToggle,
  );
const tiles = () => document.querySelector<HTMLElement>('[data-gopro-tiles]');

// a portrait GoPro video, like GX012149
const showPlayer = async () => {
  preloadConfigWithoutMap();
  const asset = factory.asset({ type: AssetTypeEnum.Video, width: 2028, height: 2704 });
  await render(ComponentHost, {
    content: VideoNativeViewer,
    contentProps: {
      asset,
      assetId: asset.id,
      loopVideo: false,
      cacheKey: null,
      playOriginalVideo: false,
      extendedControls: true,
    },
    client: queryClient,
  });
  await expect.poll(() => document.querySelector('media-controller')).not.toBeNull();
  return document.querySelector<HTMLElement>('media-controller')!;
};

// Headless Chromium cannot go fullscreen, so the document says the player is the fullscreen element.
const setFullscreen = (element: Element | null) => {
  if (element) {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
  } else {
    Reflect.deleteProperty(document, 'fullscreenElement');
  }
  document.dispatchEvent(new Event('fullscreenchange'));
};

beforeEach(() => goproManager.reset());
afterEach(() => setFullscreen(null));
afterAll(() => goproManager.reset());

test('has the trail bar and the tiles in the player settings menu', async ({ api, settle }) => {
  api.on({ getAssetGopro: () => ({ json: { gopro: goproData({ trails: goproTrails() }) } }) });
  await showPlayer();
  await settle();

  await expect.poll(toggles).toEqual(['trail-bar', 'tile-trail', 'tile-speed', 'tile-altitude']);
});

test('keeps the tiles beside the player, and inside it while it is fullscreen', async ({ api, settle }) => {
  api.on({ getAssetGopro: () => ({ json: { gopro: goproData({ trails: goproTrails() }) } }) });
  const player = await showPlayer();
  await settle();

  await expect.poll(tiles).not.toBeNull();
  expect(player.contains(tiles())).toBe(false);
  expect(tiles()!.style.top).toBe('72px');

  // media-chrome makes the player itself fullscreen: the tiles move into it, in the corner of the screen
  setFullscreen(player);
  await expect.poll(() => player.contains(tiles())).toBe(true);
  expect(tiles()!.style.top).toBe('16px');
  expect(tiles()!.parentElement!.slot).toBe('top-chrome');
  expect(tiles()!.parentElement!.hasAttribute('noautohide')).toBe(true);
  expect(document.querySelectorAll('[data-gopro-tiles]')).toHaveLength(1);

  setFullscreen(null);
  await expect.poll(() => player.contains(tiles())).toBe(false);
  expect(tiles()!.style.top).toBe('72px');
});

test('has no GoPro items or tiles for other videos', async ({ api, settle }) => {
  api.on({ getAssetGopro: () => ({ json: { gopro: null } }) });
  await showPlayer();
  await settle();

  expect(api.getAssetGopro).toHaveBeenCalled();
  expect(toggles()).toEqual([]);
  expect(tiles()).toBeNull();
});
