import { searchAssetStatistics, type StatisticsSearchDto } from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

export const searchQueryKey = ['search'];

/** How many assets a search finds, without finding them. */
export const getSearchStatisticsQuery = (dto: StatisticsSearchDto) =>
  queryOptions({
    queryKey: [...searchQueryKey, 'statistics', dto],
    queryFn: ({ signal }) => searchAssetStatistics({ statisticsSearchDto: dto }, { signal }),
    select: ({ total }) => total,
  });
