import { Column, ForeignKeyColumn, Table, Timestamp, UpdateDateColumn, type Generated } from '@immich/sql-tools';
import { AssetTable } from 'src/schema/tables/asset.table.js';
import type { GoproData } from 'src/utils/gopro/derive.js';

/** What a GoPro video recorded besides picture and sound: HiLights, GPS track, sensor events. */
@Table('asset_gopro')
export class AssetGoproTable {
  @ForeignKeyColumn(() => AssetTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', primary: true })
  assetId!: string;

  // The columns from here to `data` repeat values from `data`, so that a search can filter on them.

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

  @Column({ type: 'integer', default: 0 })
  crashCount!: Generated<number>;

  // seconds, the longest airtime; 0 without any
  @Column({ type: 'real', default: 0 })
  airtimeLongest!: Generated<number>;

  // g, the biggest impact; 0 without any
  @Column({ type: 'real', default: 0 })
  impactMax!: Generated<number>;

  // dBFS, the loudest moment; null without audio level readings
  @Column({ type: 'real', nullable: true })
  audioPeak!: number | null;

  @Column({ type: 'jsonb' })
  data!: GoproData;

  // when the data was last read from the file
  @UpdateDateColumn()
  updatedAt!: Generated<Timestamp>;
}
