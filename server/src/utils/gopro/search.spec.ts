import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { describe, expect, it } from 'vitest';
import { DB } from 'src/schema/index.js';
import { searchAssetBuilderLegacy } from 'src/utils/database.js';
import { deriveGopro } from 'src/utils/gopro/derive.js';
import {
  GOPRO_LOUD_DBFS,
  SearchGoproOptions,
  getGoproSearchColumns,
  hasGoproConditions,
  withGoproConditions,
} from 'src/utils/gopro/search.js';

// builds the SQL without a database
const db = new Kysely<DB>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

const compile = (options: SearchGoproOptions) =>
  withGoproConditions(db.selectFrom('asset').select('asset.id'), options).compile();

const data = deriveGopro({
  duration: 30,
  muid: null,
  settings: {},
  hilights: { hmmt: [1000, 2000, 3000], hlmt: [] },
  telemetryPayloads: 0,
  gps: [],
  gpsTimes: [],
  accl: [],
  gravity: [],
  audioLevel: [],
  wind: [],
  micWet: [],
});

describe(getGoproSearchColumns.name, () => {
  it('should take the searchable values from the GoPro data', () => {
    const gopro = {
      ...data,
      gps: {
        distance: 1614,
        ascent: 12,
        descent: 221,
        maxSpeed: 12.8,
        averageSpeed: 4,
        maxAltitude: 1100,
        minAltitude: 880,
      },
      events: {
        airtime: [
          { t: 4, duration: 0.42 },
          { t: 9, duration: 0.74 },
        ],
        impacts: [
          { t: 5, g: 6.1 },
          { t: 12, g: 9.6 },
          { t: 20, g: 4.8 },
        ],
        loud: [],
        crashes: [{ t: 12, g: 9.6, speedBefore: 6 }],
      },
      stats: { ...data.stats, airtimeLongest: 0.74, audioPeak: -1.5 },
    };

    expect(getGoproSearchColumns(gopro)).toEqual({
      hilightCount: 3,
      distance: 1614,
      descent: 221,
      maxSpeed: 12.8,
      crashCount: 1,
      airtimeLongest: 0.74,
      impactMax: 9.6,
      audioPeak: -1.5,
    });
  });

  it('should give zeros and nulls for a video without GPS, sensors or audio', () => {
    expect(getGoproSearchColumns(data)).toEqual({
      hilightCount: 3,
      distance: null,
      descent: null,
      maxSpeed: null,
      crashCount: 0,
      airtimeLongest: 0,
      impactMax: 0,
      audioPeak: null,
    });
  });
});

describe(hasGoproConditions.name, () => {
  it('should count false and 0 as conditions', () => {
    expect(hasGoproConditions({})).toBe(false);
    expect(hasGoproConditions({ goproHasHilight: false })).toBe(true);
    expect(hasGoproConditions({ goproMinAirtime: 0 })).toBe(true);
  });
});

describe(withGoproConditions.name, () => {
  it('should leave a search without GoPro conditions alone', () => {
    const { sql, parameters } = compile({});
    expect(sql).toBe('select "asset"."id" from "asset"');
    expect(parameters).toEqual([]);
  });

  it('should keep the GoPro videos that have what was asked for', () => {
    const { sql, parameters } = compile({ goproHasHilight: true, goproHasTrack: true, goproHasCrash: true });
    expect(sql).toBe(
      'select "asset"."id" from "asset" where exists (select from "asset_gopro" where "asset_gopro"."assetId" = "asset"."id"' +
        ' and "asset_gopro"."hilightCount" > $1 and "asset_gopro"."distance" is not null and "asset_gopro"."crashCount" > $2)',
    );
    expect(parameters).toEqual([0, 0]);
  });

  it('should keep the GoPro videos that do not have it when asked with false', () => {
    const { sql } = compile({ goproHasHilight: false, goproHasTrack: false, goproHasCrash: false, goproIsLoud: false });
    expect(sql).toContain('"asset_gopro"."hilightCount" = $1');
    expect(sql).toContain('"asset_gopro"."distance" is null');
    expect(sql).toContain('"asset_gopro"."crashCount" = $2');
    // a video without audio readings is not loud
    expect(sql).toContain('("asset_gopro"."audioPeak" < $3::real or "asset_gopro"."audioPeak" is null)');
  });

  it('should compare the minimums as real, like the columns', () => {
    const { sql, parameters } = compile({
      goproMinSpeed: 6.944,
      goproMinDistance: 500,
      goproMinDescent: 50,
      goproMinAirtime: 0.7,
      goproMinImpact: 6.5,
      goproIsLoud: true,
    });
    expect(sql).toContain('"asset_gopro"."maxSpeed" >= $1::real');
    expect(sql).toContain('"asset_gopro"."distance" >= $2::real');
    expect(sql).toContain('"asset_gopro"."descent" >= $3::real');
    expect(sql).toContain('"asset_gopro"."airtimeLongest" >= $4::real');
    expect(sql).toContain('"asset_gopro"."impactMax" >= $5::real');
    expect(sql).toContain('"asset_gopro"."audioPeak" >= $6::real');
    expect(parameters).toEqual([6.944, 500, 50, 0.7, 6.5, GOPRO_LOUD_DBFS]);
  });

  it('should check every condition in one subquery', () => {
    const { sql } = compile({
      goproHasHilight: true,
      goproHasTrack: true,
      goproMinSpeed: 1,
      goproMinDistance: 1,
      goproMinDescent: 1,
      goproHasCrash: true,
      goproMinAirtime: 1,
      goproMinImpact: 1,
      goproIsLoud: true,
    });
    expect(sql.match(/exists/g)).toHaveLength(1);
    expect(sql.match(/ and /g)).toHaveLength(9);
  });

  it('should be part of the search query', () => {
    const { sql } = searchAssetBuilderLegacy(db, { goproMinAirtime: 0.5, isFavorite: true })
      .selectAll('asset')
      .compile();
    expect(sql).toContain('exists (select from "asset_gopro" where "asset_gopro"."assetId" = "asset"."id"');
    expect(sql).toContain('"asset_gopro"."airtimeLongest" >= $');
    expect(sql).toContain('"asset"."isFavorite" = $');
  });
});
