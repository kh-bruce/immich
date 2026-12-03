import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE "asset_gopro" ADD "crashCount" integer NOT NULL DEFAULT 0;`.execute(db);
  await sql`ALTER TABLE "asset_gopro" ADD "airtimeLongest" real NOT NULL DEFAULT 0;`.execute(db);
  await sql`ALTER TABLE "asset_gopro" ADD "impactMax" real NOT NULL DEFAULT 0;`.execute(db);
  await sql`ALTER TABLE "asset_gopro" ADD "audioPeak" real;`.execute(db);
  // the same values the metadata job stores (getGoproSearchColumns), so no rescan is needed
  await sql`UPDATE "asset_gopro" SET
  "crashCount" = jsonb_array_length("data"->'events'->'crashes'),
  "airtimeLongest" = ("data"->'stats'->>'airtimeLongest')::real,
  "impactMax" = coalesce((SELECT max(("impact"->>'g')::real) FROM jsonb_array_elements("data"->'events'->'impacts') AS "impact"), 0),
  "audioPeak" = ("data"->'stats'->>'audioPeak')::real;`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE "asset_gopro" DROP COLUMN "crashCount";`.execute(db);
  await sql`ALTER TABLE "asset_gopro" DROP COLUMN "airtimeLongest";`.execute(db);
  await sql`ALTER TABLE "asset_gopro" DROP COLUMN "impactMax";`.execute(db);
  await sql`ALTER TABLE "asset_gopro" DROP COLUMN "audioPeak";`.execute(db);
}
