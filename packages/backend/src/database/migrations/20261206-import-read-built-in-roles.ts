import {
  PermissionResource,
  PermissionVerb,
  builtInRoleIds,
} from "@exposurenexus/contracts/model/rbac";
import { type Kysely } from "kysely";

const builtInImportReaders = [builtInRoleIds.viewer, builtInRoleIds.editor, builtInRoleIds.admin];

// Custom roles keep the permissions their admin gave them; only built-in roles gain import:read.
// oxlint-disable-next-line typescript/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  await db
    .insertInto("role_permission_assignment")
    .values(
      builtInImportReaders.map((roleId) => ({
        roleId,
        resource: PermissionResource.Import,
        verb: PermissionVerb.Read,
      })),
    )
    .onConflict((oc) => oc.columns(["roleId", "resource", "verb"]).doNothing())
    .execute();
}

// oxlint-disable-next-line typescript/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db
    .deleteFrom("role_permission_assignment")
    .where("resource", "=", PermissionResource.Import)
    .where("verb", "=", PermissionVerb.Read)
    .where("roleId", "in", builtInImportReaders)
    .execute();
}
