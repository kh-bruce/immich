import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { getAssetGopro, getAssetGoproTrails } from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

export const goproQueryKey = ['gopro'];

/**
GoPro data of an asset; `null` when it has none (photos, videos from other cameras). Not asked for on a shared
link, where the server refuses it.
*/
export const getAssetGoproQuery = (assetId: string) =>
  queryOptions({
    queryKey: [...goproQueryKey, assetId],
    queryFn: ({ signal }) => getAssetGopro({ id: assetId }, { signal }),
    enabled: !authManager.isSharedLink,
    select: ({ gopro }) => gopro,
  });

/** The trails and lifts around the track of a GoPro video, to draw under it; `null` when it has no trails. */
export const getAssetGoproTrailsQuery = (assetId: string) =>
  queryOptions({
    queryKey: [...goproQueryKey, assetId, 'trails'],
    queryFn: ({ signal }) => getAssetGoproTrails({ id: assetId }, { signal }),
    select: ({ map }) => map,
  });
