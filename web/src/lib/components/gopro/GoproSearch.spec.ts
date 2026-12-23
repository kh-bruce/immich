import { searchManager } from '#lib/managers/search-manager.svelte.ts';
import { Route } from '#lib/route.ts';
import { test } from '#test/unit/fixtures.ts';
import type { StatisticsSearchDto } from '@immich/sdk';
import { page, userEvent } from 'vitest/browser';
import Page from '../../../routes/(user)/search/[[photos=photos]]/[[assetId=id]]/+page.svelte';
import { load } from '../../../routes/(user)/search/[[photos=photos]]/[[assetId=id]]/+page.ts';

// The GoPro filter of the search menu and the GoPro conditions on the search results (gopro/PART3.md, step 5).

// Five GoPro videos with what the server keeps of them: speed in m/s, distance and descent in metres.
type Video = {
  hilight: boolean;
  crash: boolean;
  airtime: number;
  impact: number;
  loud: boolean;
  speed: number | null;
  distance: number | null;
  descent: number | null;
};
const VIDEOS: Video[] = [
  { hilight: true, crash: false, airtime: 0.8, impact: 7, loud: true, speed: 12, distance: 2500, descent: 300 },
  { hilight: true, crash: true, airtime: 0.3, impact: 9, loud: false, speed: 8, distance: 1200, descent: 120 },
  { hilight: false, crash: false, airtime: 0.6, impact: 5, loud: true, speed: 10, distance: 3000, descent: 400 },
  { hilight: false, crash: false, airtime: 0, impact: 0, loud: false, speed: null, distance: null, descent: null },
  { hilight: true, crash: false, airtime: 1.1, impact: 6.8, loud: false, speed: null, distance: null, descent: null },
];

const atLeast = (value: number | null, minimum?: number) =>
  minimum === undefined || (value !== null && value >= minimum);
const same = (value: boolean, wanted?: boolean) => wanted === undefined || value === wanted;

// the GoPro conditions as the server applies them
const countVideos = (dto: StatisticsSearchDto) =>
  VIDEOS.filter(
    (video) =>
      same(video.hilight, dto.goproHasHilight) &&
      same(video.distance !== null, dto.goproHasTrack) &&
      same(video.crash, dto.goproHasCrash) &&
      same(video.loud, dto.goproIsLoud) &&
      atLeast(video.airtime, dto.goproMinAirtime) &&
      atLeast(video.impact, dto.goproMinImpact) &&
      atLeast(video.speed, dto.goproMinSpeed) &&
      atLeast(video.distance, dto.goproMinDistance) &&
      atLeast(video.descent, dto.goproMinDescent),
  ).length;

const counts = () =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('[data-gopro-search] [data-gopro-count]')].map((item) => [
      item.dataset.goproCount,
      item.dataset.goproCount === 'total' ? Number(item.dataset.count) : Number(item.textContent),
    ]),
  );
const button = (name: string) => document.querySelector<HTMLElement>(`[data-gopro-filter="${CSS.escape(name)}"]`)!;
const slider = (name: string) =>
  document.querySelector<HTMLInputElement>(`[data-gopro-slider="${CSS.escape(name)}"] input`)!;
// the slider of air is dim until air is selected
const isAirtimeSelected = () =>
  slider('airtime').closest<HTMLElement>('[data-gopro-slider]')!.dataset.selected !== undefined;
const drag = (name: string, value: number) => {
  slider(name).value = String(value);
  slider(name).dispatchEvent(new Event('input', { bubbles: true }));
};
const chips = () =>
  [...document.querySelectorAll('#search-chips > div > div')].map((chip) =>
    chip.textContent?.replaceAll(/\s+/g, ' ').trim(),
  );

test.beforeEach(({ api }) => {
  api.on({ searchAssetStatistics: ({ body }) => ({ json: { total: countVideos(body) } }) });
});

test.afterEach(() => {
  searchManager.reset();
});

test('counts the videos while the conditions change', async ({ api, router, render, settle, app }) => {
  await router.goto(Route.search({}));
  await render(Page, load);
  await settle();
  await app.search.openFilter('gopro_search');

  // all five GoPro videos; with HiLight three; a crash one; air of 0.5 s three; an impact of 6.5 G three; loud two
  await expect.poll(counts).toEqual({ total: 5, hilight: 3, crash: 1, airtime: 3, impact: 3, loud: 2 });
  expect(api.searchAssetStatistics).toHaveBeenCalledWith({
    body: { visibility: 'timeline', goproMinImpact: 0 },
  });

  await userEvent.click(button('hilight'));
  expect(searchManager.filter.gopro.hasHilight).toBe(true);
  await expect.element(button('hilight')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(counts).toEqual({ total: 3, hilight: 3, crash: 1, airtime: 2, impact: 3, loud: 1 });

  // dragging the slider of air selects air
  expect(isAirtimeSelected()).toBe(false);
  drag('airtime', 0.8);
  expect(searchManager.filter.gopro.events.airtime).toBe(true);
  expect(searchManager.filter.gopro.minAirtime).toBe(0.8);
  await expect.element(button('airtime')).toHaveAttribute('aria-pressed', 'true');
  expect(isAirtimeSelected()).toBe(true);
  await expect.poll(counts).toEqual({ total: 2, hilight: 2, crash: 0, airtime: 2, impact: 2, loud: 1 });

  // 40 km/h, sent in m/s
  drag('speed', 40);
  await expect.poll(counts).toEqual({ total: 1, hilight: 1, crash: 0, airtime: 1, impact: 1, loud: 1 });
  expect(api.searchAssetStatistics).toHaveBeenCalledWith({
    body: { visibility: 'timeline', goproHasHilight: true, goproMinAirtime: 0.8, goproMinSpeed: 40 / 3.6 },
  });

  // the search goes into the address like Immich's own conditions
  await userEvent.click(app.search.filters.getByRole('button', { name: 'search', exact: true }));
  await expect
    .poll(() => JSON.parse(router.url.searchParams.get('query') ?? '{}') as unknown)
    .toEqual({ goproHasHilight: true, goproMinAirtime: 0.8, goproMinSpeed: 40 / 3.6 });
});

test('counts once a slider rests, not at every step', async ({ api, router, render, settle, app }) => {
  await router.goto(Route.search({}));
  await render(Page, load);
  await settle();
  await app.search.openFilter('gopro_search');
  await expect.poll(() => counts().total).toBe(5);
  let requests = 0;
  api.on({
    searchAssetStatistics: ({ body }) => {
      requests++;
      return { json: { total: countVideos(body) } };
    },
  });

  for (const speed of [5, 10, 15, 20, 25, 30, 35, 40]) {
    drag('speed', speed);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  await expect.poll(() => counts().total).toBe(1);
  await settle();
  // one for the total and one for each of the five buttons
  expect(requests).toBe(6);
});

test('puts the sliders of air and impact back to 0.5 s and 6.5 G unless they are selected', async ({
  router,
  render,
  settle,
  app,
}) => {
  await router.goto(Route.search({ goproMinImpact: 9 }));
  await render(Page, load);
  await settle();
  searchManager.filter.gopro.minAirtime = 1.2;

  await app.search.openFilter('gopro_search');
  expect(searchManager.filter.gopro.minAirtime).toBe(0.5);
  // the impact of the search stays
  expect(searchManager.filter.gopro.minImpact).toBe(9);
  expect(slider('airtime').value).toBe('0.5');
  expect(slider('impact').value).toBe('9');
});

test('shows the GoPro conditions of the search with their values and the count', async ({ router, render, settle }) => {
  await router.goto(
    Route.search({ goproHasHilight: true, goproMinAirtime: 0.8, goproMinSpeed: 40 / 3.6, goproMinDistance: 1500 }),
  );
  await render(Page, load);
  await settle();

  expect(chips()).toEqual([
    'gopro_search_hilight',
    'gopro_sensor_kind_airtime gopro_search_term_airtime',
    'gopro_track_max_speed ≥ 40 km/h',
    'gopro_track_distance ≥ 1.5 km',
  ]);
  await expect.poll(() => document.querySelector<HTMLElement>('[data-gopro-result-count]')?.dataset.count).toBe('1');
  await expect.element(page.getByText('gopro_search_no_results')).toBeVisible();

  // the filter opens with the conditions of the search
  expect(searchManager.filter.gopro).toMatchObject({
    hasHilight: true,
    events: { crash: false, airtime: true, impact: false, loud: false },
    minAirtime: 0.8,
    minSpeed: 40,
    minDistance: 1.5,
  });
});
