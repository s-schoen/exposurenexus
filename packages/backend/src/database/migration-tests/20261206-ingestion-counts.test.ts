import { PGlite } from "@electric-sql/pglite";
import { Kysely, PGliteDialect, sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import * as migration from "../migrations/20261206-ingestion-counts.js";

const completedId = "40b71ac1-b003-46b4-a1fc-8e8d384dd140";
const failedId = "6f1c2e7a-35d4-4c55-9f0e-1d1b2a3c4d5e";

describe("20261206 ingestion counts migration", () => {
  let pgLite: PGlite | null = null;
  let db: Kysely<object> | null = null;

  async function startDatabase(): Promise<Kysely<object>> {
    pgLite = new PGlite("memory://");
    await pgLite.waitReady;
    db = new Kysely({
      dialect: new PGliteDialect({ pglite: pgLite }),
    });
    await sql`
      create table "ingestion" (
        "id" uuid primary key,
        "source" text not null,
        "status" text not null,
        "failureCode" text
      )
    `.execute(db);
    await sql`
      insert into "ingestion" ("id", "source", "status", "failureCode")
      values
        (${completedId}, 'trivy', 'completed', null),
        (${failedId}, 'trivy', 'failed', 'ingestion.parse_failed')
    `.execute(db);
    return db;
  }

  async function ingestionColumns(database: Kysely<object>): Promise<string[]> {
    const result = await sql<{ column_name: string }>`
      select column_name from information_schema.columns
      where table_name = 'ingestion' order by ordinal_position
    `.execute(database);
    return result.rows.map((row) => row.column_name);
  }

  afterEach(async () => {
    if (db) {
      await db.destroy();
      db = null;
    }

    if (pgLite && !pgLite.closed) {
      await pgLite.close();
      pgLite = null;
    }
  });

  it("leaves existing ingestions without recorded counts", { timeout: 15_000 }, async () => {
    const database = await startDatabase();

    await migration.up(database);

    const unrecorded = {
      skippedCount: null,
      observationCount: null,
      createdFindingCount: null,
      updatedFindingCount: null,
      reopenedFindingCount: null,
      unresolvedAssetCount: null,
      unresolvedFindingCount: null,
    };
    await expect(
      sql`select * from "ingestion" order by "status"`.execute(database),
    ).resolves.toMatchObject({
      rows: [
        { id: completedId, ...unrecorded },
        { id: failedId, ...unrecorded },
      ],
    });
  });

  it("restores the original ingestion columns on rollback", { timeout: 15_000 }, async () => {
    const database = await startDatabase();

    await migration.up(database);
    await sql`
      update "ingestion"
      set "skippedCount" = 0, "observationCount" = 1, "createdFindingCount" = 1,
        "updatedFindingCount" = 0, "reopenedFindingCount" = 0, "unresolvedAssetCount" = 0,
        "unresolvedFindingCount" = 0
      where "id" = ${completedId}
    `.execute(database);
    await migration.down(database);

    await expect(ingestionColumns(database)).resolves.toEqual([
      "id",
      "source",
      "status",
      "failureCode",
    ]);
  });
});
