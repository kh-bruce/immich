import { sql, type SelectQueryBuilder } from 'kysely';
import type { DB } from 'src/schema/index.js';
import type { GoproData } from 'src/utils/gopro/derive.js';

// A video is loud when its loudest moment is this close to the top of the recording range.
export const GOPRO_LOUD_DBFS = -2;

/** The GoPro conditions of a search. Each one also limits the results to GoPro videos. */
export interface SearchGoproOptions {
  goproHasHilight?: boolean;
  goproHasTrack?: boolean;
  // m/s, the top speed of the video
  goproMinSpeed?: number;
  // metres
  goproMinDistance?: number;
  goproMinDescent?: number;
  goproHasCrash?: boolean;
  // seconds, the longest airtime of the video
  goproMinAirtime?: number;
  // g, the biggest impact of the video
  goproMinImpact?: number;
  goproIsLoud?: boolean;
}

export const GOPRO_SEARCH_FIELDS = [
  'goproHasHilight',
  'goproHasTrack',
  'goproMinSpeed',
  'goproMinDistance',
  'goproMinDescent',
  'goproHasCrash',
  'goproMinAirtime',
  'goproMinImpact',
  'goproIsLoud',
] as const satisfies readonly (keyof SearchGoproOptions)[];

export const hasGoproConditions = (options: SearchGoproOptions) =>
  GOPRO_SEARCH_FIELDS.some((field) => options[field] !== undefined);

/** The columns of `asset_gopro` that a search filters on, taken from the GoPro data. */
export const getGoproSearchColumns = (data: GoproData) => ({
  hilightCount: data.hilights.length,
  distance: data.gps?.distance ?? null,
  descent: data.gps?.descent ?? null,
  maxSpeed: data.gps?.maxSpeed ?? null,
  crashCount: data.events.crashes.length,
  airtimeLongest: data.stats.airtimeLongest,
  impactMax: Math.max(0, ...data.events.impacts.map(({ g }) => g)),
  audioPeak: data.stats.audioPeak,
});

// The columns are `real`. Comparing them with a `real` keeps a stored 0.7 equal to a minimum of 0.7:
// as a double the column value would be 0.699999988.
const asReal = (value: number) => sql<number>`${value}::real`;

/** Keeps the assets whose GoPro data meets every GoPro condition of the search. */
export function withGoproConditions<O>(qb: SelectQueryBuilder<DB, 'asset', O>, options: SearchGoproOptions) {
  if (!hasGoproConditions(options)) {
    return qb;
  }

  const {
    goproHasHilight,
    goproHasTrack,
    goproMinSpeed,
    goproMinDistance,
    goproMinDescent,
    goproHasCrash,
    goproMinAirtime,
    goproMinImpact,
    goproIsLoud,
  } = options;

  return qb.where((eb) =>
    eb.exists(
      eb
        .selectFrom('asset_gopro')
        .whereRef('asset_gopro.assetId', '=', 'asset.id')
        .$if(goproHasHilight !== undefined, (qb) =>
          qb.where('asset_gopro.hilightCount', goproHasHilight ? '>' : '=', 0),
        )
        .$if(goproHasTrack !== undefined, (qb) =>
          qb.where('asset_gopro.distance', goproHasTrack ? 'is not' : 'is', null),
        )
        .$if(goproMinSpeed !== undefined, (qb) => qb.where('asset_gopro.maxSpeed', '>=', asReal(goproMinSpeed!)))
        .$if(goproMinDistance !== undefined, (qb) => qb.where('asset_gopro.distance', '>=', asReal(goproMinDistance!)))
        .$if(goproMinDescent !== undefined, (qb) => qb.where('asset_gopro.descent', '>=', asReal(goproMinDescent!)))
        .$if(goproHasCrash !== undefined, (qb) => qb.where('asset_gopro.crashCount', goproHasCrash ? '>' : '=', 0))
        .$if(goproMinAirtime !== undefined, (qb) =>
          qb.where('asset_gopro.airtimeLongest', '>=', asReal(goproMinAirtime!)),
        )
        .$if(goproMinImpact !== undefined, (qb) => qb.where('asset_gopro.impactMax', '>=', asReal(goproMinImpact!)))
        .$if(goproIsLoud !== undefined, (qb) =>
          goproIsLoud
            ? qb.where('asset_gopro.audioPeak', '>=', asReal(GOPRO_LOUD_DBFS))
            : qb.where((eb) =>
                eb.or([
                  eb('asset_gopro.audioPeak', '<', asReal(GOPRO_LOUD_DBFS)),
                  eb('asset_gopro.audioPeak', 'is', null),
                ]),
              ),
        ),
    ),
  );
}
