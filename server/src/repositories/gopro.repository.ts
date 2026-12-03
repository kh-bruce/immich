import { Injectable } from '@nestjs/common';
import { sql, type Insertable, type Kysely } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DummyValue, GenerateSql } from 'src/decorators.js';
import { DB } from 'src/schema/index.js';
import { AssetGoproTable } from 'src/schema/tables/asset-gopro.table.js';
import { readGoproFile } from 'src/utils/gopro/reader.js';

@Injectable()
export class GoproRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  /** Reads the GoPro data of a video file. Only reads the file; null when it has no GoPro data. */
  readFile(path: string) {
    return readGoproFile(path);
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  getByAssetId(assetId: string) {
    return this.db
      .selectFrom('asset_gopro')
      .selectAll('asset_gopro')
      .where('asset_gopro.assetId', '=', assetId)
      .executeTakeFirst();
  }

  /** Stores the GoPro data of an asset, replacing what was stored before. */
  async upsert(row: Insertable<AssetGoproTable>): Promise<void> {
    await this.db
      .insertInto('asset_gopro')
      .values(row)
      .onConflict((oc) =>
        oc.column('assetId').doUpdateSet((eb) => ({
          hilightCount: eb.ref('excluded.hilightCount'),
          distance: eb.ref('excluded.distance'),
          descent: eb.ref('excluded.descent'),
          maxSpeed: eb.ref('excluded.maxSpeed'),
          crashCount: eb.ref('excluded.crashCount'),
          airtimeLongest: eb.ref('excluded.airtimeLongest'),
          impactMax: eb.ref('excluded.impactMax'),
          audioPeak: eb.ref('excluded.audioPeak'),
          data: eb.ref('excluded.data'),
          updatedAt: sql`now()`,
        })),
      )
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  async delete(assetId: string): Promise<void> {
    await this.db.deleteFrom('asset_gopro').where('assetId', '=', assetId).execute();
  }
}
