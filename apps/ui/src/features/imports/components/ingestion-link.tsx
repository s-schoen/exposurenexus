import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { createIngestionByIDQueryOptions } from "@/features/imports/queries/ingestions.ts";
import { formatShortDate } from "@/lib/format.ts";

/**
 * A link to the import that created a record, labelled with its date, such as "Imported Jan 8".
 * The date comes from the cached ingestion read, shared by every link to the same import. While
 * it loads, or when the read fails (a 403 without `import:read`), the label is a plain
 * "Imported": the link still shows, because the UI can't check permissions.
 */
export function IngestionLink({ ingestionId }: { ingestionId: string }) {
  const ingestion = useQuery(createIngestionByIDQueryOptions(ingestionId));

  return (
    <Link
      to="/imports/$id"
      params={{ id: ingestionId }}
      className="text-xs text-subtle-foreground underline-offset-2 hover:text-foreground hover:underline"
    >
      {ingestion.data ? `Imported ${formatShortDate(ingestion.data.createdAt)}` : "Imported"}
    </Link>
  );
}
