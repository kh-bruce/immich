import GoproDetailPanel from '#lib/components/gopro/GoproDetailPanel.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { goproData, preloadConfigWithoutMap } from '#test/unit/gopro-data.ts';
import ComponentHost from '#test/unit/mocks/ComponentHost.svelte';
import { AssetTypeEnum, type AssetResponseDto } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

const show = (asset: AssetResponseDto) => {
  preloadConfigWithoutMap();
  return render(ComponentHost, { content: GoproDetailPanel, contentProps: { asset }, client: queryClient });
};

const video = () => factory.asset({ type: AssetTypeEnum.Video });

beforeEach(() => {
  goproManager.reset();
  goproManager.actionMode = true;
});
afterAll(() => goproManager.reset());

test('shows the sections for a GoPro video', async ({ api, settle }) => {
  const asset = video();
  api.on({ getAssetGopro: () => ({ json: { gopro: goproData() } }) });

  await show(asset);
  await settle();

  expect(api.getAssetGopro).toHaveBeenCalledWith({ params: { id: asset.id } });
  await expect.element(page.getByRole('button', { name: /^gopro_section_sensor\b/ })).toBeVisible();
  await expect.element(page.getByRole('status')).not.toBeInTheDocument();
  await expect.element(page.getByRole('textbox')).not.toBeInTheDocument();
  await expect.element(page.getByRole('button', { name: 'gopro_action_mode' })).toHaveAttribute('aria-pressed', 'true');
});

test('shows only the notice for a video without GoPro data', async ({ api, settle }) => {
  api.on({ getAssetGopro: () => ({ json: { gopro: null } }) });

  await show(video());
  await settle();

  await expect.element(page.getByRole('status')).toHaveTextContent('gopro_unsupported');
  await expect.element(page.getByRole('button', { name: /^gopro_section_/ })).not.toBeInTheDocument();
  await expect.element(page.getByRole('textbox')).not.toBeInTheDocument();
});

test('does not ask the server about photos', async ({ api, settle }) => {
  await show(factory.asset({ type: AssetTypeEnum.Image }));
  await settle();

  await expect.element(page.getByRole('status')).toHaveTextContent('gopro_unsupported');
  expect(api.getAssetGopro).not.toHaveBeenCalled();
});
