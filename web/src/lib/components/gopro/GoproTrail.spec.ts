import GoproActionSections from '#lib/components/gopro/GoproActionSections.svelte';
import GoproHilightList from '#lib/components/gopro/GoproHilightList.svelte';
import GoproTrackSection from '#lib/components/gopro/GoproTrackSection.svelte';
import GoproTrailLegend from '#lib/components/gopro/GoproTrailLegend.svelte';
import GoproTrailList from '#lib/components/gopro/GoproTrailList.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
import { payload } from '#test/common/payloads.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { FakePlayer, goproData, goproTrailMap, goproTrails, preloadConfigWithoutMap } from '#test/unit/gopro-data.ts';
import ComponentHost from '#test/unit/mocks/ComponentHost.svelte';
import {
  AssetTypeEnum,
  GoproTrailConfidence,
  GoproTrailSegmentKind,
  type GoproGpsSummaryDto,
  type GoproTrackDto,
  type GoproTrailSegmentDto,
} from '@immich/sdk';
import type { Component } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

const ASSET_ID = 'asset-1';

// Time after the last trail, away from every way.
const off: GoproTrailSegmentDto = {
  kind: GoproTrailSegmentKind.Off,
  start: 102.44,
  end: 110.2,
  name: null,
  difficulty: null,
  confidence: null,
  distance: 20.4,
  maxSpeed: 2,
  alternatives: [],
};

// The text of an element with its whitespace collapsed, for checking the start or end of a row.
const textOf = (element: Element) => element.textContent?.replaceAll(/\s+/g, ' ').trim() ?? '';

const show = (content: Component<never>, contentProps: Record<string, unknown>) =>
  render(ComponentHost, { content, contentProps, client: queryClient });

const preloadConfigWithMap = () => {
  const config = payload.publicConfig();
  queryClient.setQueryData(getPublicConfigQuery().queryKey, { ...config, map: { ...config.map, enabled: true } });
};

beforeEach(() => {
  goproManager.reset();
  preloadConfigWithoutMap();
});
afterAll(() => goproManager.reset());

describe('GoproTrailList', () => {
  const rows = () => page.getByRole('list').getByRole('button');

  test('lists each trail with its difficulty, distance, top speed and confidence', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    await show(GoproTrailList, { assetId: ASSET_ID, segments: goproTrails() });
    await settle();

    await expect.element(page.getByText('gopro_trail_title')).toBeVisible();
    expect(rows().elements()).toHaveLength(6);
    await expect.element(rows().nth(0)).toHaveTextContent('Longhorn 0:00–0:08 · Blue · 36 m · gopro_trail_top_speed');
    expect(textOf(rows().nth(4).element())).toMatch(
      /^Lower Ez Does It gopro_trail_confidence_medium 1:07–1:15 · Green /,
    );
    expect(document.querySelector<SVGElement>('[data-trail-icon]')?.dataset.trailIcon).toBe('blue');
    await expect.element(page.getByText('gopro_trail_source')).toBeVisible();
  });

  test('shows the other possible trails only when unsure', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    await show(GoproTrailList, { assetId: ASSET_ID, segments: goproTrails() });
    await settle();

    // Naughty Hands and Monkey Hands; Lower A-Line is sure, so its merged piece stays hidden
    expect(page.getByText('gopro_trail_alternatives').elements()).toHaveLength(2);
    expect(textOf(rows().nth(2).element())).toMatch(
      /^Naughty Hands gopro_trail_confidence_low .* gopro_trail_alternatives$/,
    );
    expect(textOf(rows().nth(1).element())).not.toContain('gopro_trail_alternatives');
  });

  test('marks the trail that is playing and jumps to the start of a trail', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    const player = new FakePlayer();
    goproManager.attachPlayer(player, ASSET_ID);
    await show(GoproTrailList, { assetId: ASSET_ID, segments: goproTrails() });
    await settle();

    await expect.element(rows().nth(0)).toHaveAttribute('aria-current', 'time');

    player.playTo(40);
    await expect.element(rows().nth(2)).toHaveAttribute('aria-current', 'time');
    await expect.element(rows().nth(0)).not.toHaveAttribute('aria-current');

    await userEvent.click(rows().nth(4));
    expect(player.currentTime).toBeCloseTo(67.82, 2);
    await expect.element(rows().nth(4)).toHaveAttribute('aria-current', 'time');
  });

  test('shows time off the trails as a gray row without a name', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    await show(GoproTrailList, { assetId: ASSET_ID, segments: [...goproTrails(), off] });
    await settle();

    const gray = page.getByRole('button', { name: 'gopro_trail_jump' });
    await expect.element(gray).toHaveTextContent('1:42–1:50 · 20 m · gopro_trail_top_speed');
    expect(textOf(gray.element())).not.toContain('gopro_trail_confidence');
    expect(gray.element().querySelector<SVGElement>('[data-trail-icon]')?.dataset.trailIcon).toBe('gap');
  });
});

describe('GoproTrailLegend', () => {
  test('explains only the trail colours on the map', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    preloadConfigWithMap();
    await show(GoproTrailLegend, { assetId: ASSET_ID });
    await settle();

    const items = page.getByRole('list', { name: 'gopro_trail_legend' }).getByRole('listitem');
    expect(items.elements().map((element) => element.textContent?.trim())).toEqual([
      'Blue',
      'Black',
      'gopro_trail_lift',
    ]);
  });

  test('is left out when maps are turned off', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    await show(GoproTrailLegend, { assetId: ASSET_ID });
    await settle();

    await expect.element(page.getByRole('list', { name: 'gopro_trail_legend' })).not.toBeInTheDocument();
  });
});

describe('GoproTrackSection', () => {
  const props = (trails: GoproTrailSegmentDto[] | null) => {
    const { track, gps } = goproData();
    return { assetId: ASSET_ID, track: track as GoproTrackDto, gps: gps as GoproGpsSummaryDto, trails };
  };

  test('lists the trails under the elevation profile', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    await show(GoproTrackSection, props(goproTrails()));
    await settle();

    const profile = page.getByRole('img', { name: 'gopro_elevation_profile_label' }).element();
    const list = document.querySelector('[data-gopro-trail-list]');
    expect(list).not.toBeNull();
    expect(profile.compareDocumentPosition(list!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('does not ask for the trail map without trails', async ({ api, settle }) => {
    await show(GoproTrackSection, props(null));
    await settle();

    await expect.element(page.getByText('gopro_trail_title')).not.toBeInTheDocument();
    expect(api.getAssetGoproTrails).not.toHaveBeenCalled();
  });
});

describe('GoproActionSections', () => {
  test('passes the trails to the track section', async ({ api, settle }) => {
    api.on({ getAssetGoproTrails: () => ({ json: { map: goproTrailMap() } }) });
    const asset = factory.asset({ type: AssetTypeEnum.Video });
    goproManager.toggleSection('track');
    await show(GoproActionSections, { asset, data: goproData({ trails: goproTrails() }) });
    await settle();

    await expect.element(page.getByText('gopro_trail_title')).toBeVisible();
  });
});

describe('GoproHilightList', () => {
  it('puts the trail before the speed', async () => {
    await render(GoproHilightList, { assetId: ASSET_ID, data: goproData({ trails: goproTrails() }) });

    // All three HiLights are on Naughty Hands, an unsure match.
    const rows = page.getByRole('button', { name: 'gopro_hilight_jump' });
    await expect.element(rows.nth(0)).toHaveTextContent('0:33 gopro_trail_unsure · 11 km/h');
  });

  it('names a sure trail as it is', async () => {
    const trails = goproTrails().map((segment) => ({ ...segment, confidence: GoproTrailConfidence.High }));
    await render(GoproHilightList, { assetId: ASSET_ID, data: goproData({ trails }) });

    const rows = page.getByRole('button', { name: 'gopro_hilight_jump' });
    await expect.element(rows.nth(2)).toHaveTextContent('0:56 Naughty Hands · 11 km/h');
  });
});
