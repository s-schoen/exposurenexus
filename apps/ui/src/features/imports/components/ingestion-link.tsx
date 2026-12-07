import { Link } from "@tanstack/react-router";

import { formatShortDate } from "@/lib/format.ts";

/**
 * A link to the import that created a record, labelled with when the record was imported, such as
 * "Imported Jan 8". The date comes from the record, so a list of these links reads no imports. The
 * link shows even without `import:read`, because the UI can't check permissions.
 */
export function IngestionLink({
  ingestionId,
  importedAt,
}: {
  ingestionId: string;
  importedAt: Date;
}) {
  return (
    <Link
      to="/imports/$id"
      params={{ id: ingestionId }}
      className="text-xs text-subtle-foreground underline-offset-2 hover:text-foreground hover:underline"
    >
      {`Imported ${formatShortDate(importedAt)}`}
    </Link>
  );
}
