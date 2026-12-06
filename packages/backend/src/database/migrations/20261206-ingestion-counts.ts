import { sql, type Kysely } from "kysely";

// Existing and failed ingestions keep null counts, meaning not recorded. No backfill.
export async function up(db: Kysely<object>): Promise<void> {
  await db.schema
    .alterTable("ingestion")
    .addColumn("skippedCount", "integer")
    .addColumn("observationCount", "integer")
    .addColumn("createdFindingCount", "integer")
    .addColumn("updatedFindingCount", "integer")
    .addColumn("reopenedFindingCount", "integer")
    .addColumn("unresolvedAssetCount", "integer")
    .addColumn("unresolvedFindingCount", "integer")
    .execute();
  await sql`
    alter table ingestion
      add constraint ingestion_counts_check
      check (
        num_nulls(
          "skippedCount", "observationCount", "createdFindingCount", "updatedFindingCount",
          "reopenedFindingCount", "unresolvedAssetCount", "unresolvedFindingCount"
        ) in (0, 7)
        and ("skippedCount" is null or "status" = 'completed')
        and "skippedCount" >= 0
        and "observationCount" >= 0
        and "createdFindingCount" >= 0
        and "updatedFindingCount" >= 0
        and "reopenedFindingCount" >= 0
        and "unresolvedAssetCount" >= 0
        and "unresolvedFindingCount" >= 0
        and "reopenedFindingCount" <= "updatedFindingCount"
      )
  `.execute(db);
}

export async function down(db: Kysely<object>): Promise<void> {
  await sql`alter table ingestion drop constraint ingestion_counts_check`.execute(db);
  await db.schema
    .alterTable("ingestion")
    .dropColumn("skippedCount")
    .dropColumn("observationCount")
    .dropColumn("createdFindingCount")
    .dropColumn("updatedFindingCount")
    .dropColumn("reopenedFindingCount")
    .dropColumn("unresolvedAssetCount")
    .dropColumn("unresolvedFindingCount")
    .execute();
}
