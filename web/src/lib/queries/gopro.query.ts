import { getAssetGopro } from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

export const goproQueryKey = ['gopro'];

/** GoPro data of an asset; `null` when it has none (photos, videos from other cameras). */
export const getAssetGoproQuery = (assetId: string) =>
  queryOptions({
    queryKey: [...goproQueryKey, assetId],
    queryFn: ({ signal }) => getAssetGopro({ id: assetId }, { signal }),
    select: ({ gopro }) => gopro,
  });
