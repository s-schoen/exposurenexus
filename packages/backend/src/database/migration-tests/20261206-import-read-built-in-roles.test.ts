import {
  PermissionResource,
  PermissionVerb,
  builtInRoleIds,
} from "@exposurenexus/contracts/model/rbac";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as migration from "../migrations/20261206-import-read-built-in-roles.js";
import { createTestDatabase } from "../test/database.js";

const customRoleId = "5b0c86a1-5f61-4b0b-9f0e-6f2d3c8f8a11";
const customReaderId = "a3f1d0c2-1b7e-4e55-8f4d-2c7d9b6e4f22";

describe("20261206 import read for built-in roles migration", () => {
  const testDb = createTestDatabase();

  beforeAll(async () => {
    await testDb.start();
    await testDb.db
      .insertInto("role")
      .values([
        { id: customRoleId, name: "analyst" },
        { id: customReaderId, name: "auditor" },
      ])
      .execute();
    await testDb.db
      .insertInto("role_permission_assignment")
      .values({
        roleId: customReaderId,
        resource: PermissionResource.Import,
        verb: PermissionVerb.Read,
      })
      .execute();
  }, 15_000);
  afterAll(async () => await testDb.dispose());

  async function importReaders() {
    const rows = await testDb.db
      .selectFrom("role_permission_assignment")
      .select("roleId")
      .where("resource", "=", PermissionResource.Import)
      .where("verb", "=", PermissionVerb.Read)
      .orderBy("roleId")
      .execute();
    return rows.map(({ roleId }) => roleId);
  }

  const builtInReaders = [builtInRoleIds.viewer, builtInRoleIds.editor, builtInRoleIds.admin];

  it("grants import:read to the built-in roles and leaves custom roles unchanged", async () => {
    expect(await importReaders()).toEqual([...builtInReaders, customReaderId].sort());

    // Running it again must not fail on the existing grants.
    await migration.up(testDb.db);
    expect(await importReaders()).toEqual([...builtInReaders, customReaderId].sort());
  });

  it("removes import:read from the built-in roles only on rollback", async () => {
    await migration.down(testDb.db);

    expect(await importReaders()).toEqual([customReaderId]);
    expect(
      await testDb.db
        .selectFrom("role_permission_assignment")
        .select(["resource", "verb"])
        .where("roleId", "=", builtInRoleIds.editor)
        .where("resource", "=", PermissionResource.Import)
        .execute(),
    ).toEqual([{ resource: "import", verb: "write" }]);
  });
});
