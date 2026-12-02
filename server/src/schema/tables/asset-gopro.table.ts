import { Column, ForeignKeyColumn, Table, Timestamp, UpdateDateColumn, type Generated } from '@immich/sql-tools';
import { AssetTable } from 'src/schema/tables/asset.table.js';
import type { GoproData } from 'src/utils/gopro/derive.js';

/** What a GoPro video recorded besides picture and sound: HiLights, GPS track, sensor events. */
@Table('asset_gopro')
export class AssetGoproTable {
  @ForeignKeyColumn(() => AssetTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', primary: true })
  assetId!: string;

  // The four columns below repeat values from `data`, so that a search can filter on them.

  @Column({ type: 'integer', default: 0 })
  hilightCount!: Generated<number>;

  // metres; null when the video has no usable GPS track
  @Column({ type: 'real', nullable: true })
  distance!: number | null;

  // metres
  @Column({ type: 'real', nullable: true })
  descent!: number | null;

  // m/s
  @Column({ type: 'real', nullable: true })
  maxSpeed!: number | null;

  @Column({ type: 'jsonb' })
  data!: GoproData;

  // when the data was last read from the file
  @UpdateDateColumn()
  updatedAt!: Generated<Timestamp>;
}
