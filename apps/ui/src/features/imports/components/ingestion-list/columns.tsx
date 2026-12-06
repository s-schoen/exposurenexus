import { Clock3, HardDrive, ListChecks, ScanLine } from "lucide-react";

import { Badge } from "@/components/ui/badge.tsx";
import { IngestionStatusIcon } from "@/features/imports/components/ingestion-status.tsx";
import {
  INGESTION_STATUS_ORDER,
  formatFileSize,
  formatIngestionStatus,
  formatIngestionTitle,
  summarizeIngestionOutcome,
} from "@/features/imports/lib/ingestion.ts";
import {
  SCANNER_SOURCE_ORDER,
  formatScannerSource,
} from "@/features/imports/lib/scanner-source.ts";
import { UserChip, formatUserProfileReference } from "@/features/users";
import { formatDateTime, formatShortDate } from "@/lib/format.ts";

import type { DataTableColumnDef, SelectOption } from "@/components/data-table/types.ts";
import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";
import type { UserProfile } from "@exposurenexus/contracts/model/user";

// Every ingestion has a creator; one whose profile can't be read is an unknown user.
const CREATOR_LABELS = { emptyLabel: "No user", unknownLabel: "Unknown user" } as const;

function matchesSelectFilter(value: string, filterValue: Array<string>) {
  return filterValue.length === 0 || filterValue.includes(value);
}

/** The known scanners, then any other source text the listed ingestions hold. */
export function createScannerOptions(ingestions: ReadonlyArray<Ingestion>): Array<SelectOption> {
  const known = new Set<string>(SCANNER_SOURCE_ORDER);
  const other = [...new Set(ingestions.map((ingestion) => ingestion.source))]
    .filter((source) => !known.has(source))
    .sort((left, right) => left.localeCompare(right));

  return [...SCANNER_SOURCE_ORDER, ...other].map((source) => ({
    label: formatScannerSource(source),
    value: source,
  }));
}

function OutcomeChip({ ingestion }: { ingestion: Ingestion }) {
  const outcome = summarizeIngestionOutcome(ingestion);

  return (
    <Badge variant="property" title="Outcome">
      <ListChecks strokeWidth={1.5} aria-hidden="true" />
      <span className={ingestion.status === "completed" ? undefined : "text-muted-foreground"}>
        {outcome.summary}
      </span>
      {outcome.unresolved !== null && (
        <span className="text-muted-foreground">· {outcome.unresolved} unresolved</span>
      )}
    </Badge>
  );
}

export function createIngestionColumns(
  ingestions: ReadonlyArray<Ingestion>,
  userProfileById: Map<string, UserProfile>,
  usersLoading: boolean,
): Array<DataTableColumnDef<Ingestion>> {
  return [
    {
      accessorKey: "status",
      cell: ({ row }) => <IngestionStatusIcon status={row.original.status} />,
      sortFn: (rowA, rowB) =>
        INGESTION_STATUS_ORDER.indexOf(rowA.original.status) -
        INGESTION_STATUS_ORDER.indexOf(rowB.original.status),
      filterFn: (row, _columnId, filterValue: Array<string>) =>
        matchesSelectFilter(row.original.status, filterValue),
      enableHiding: false,
      meta: {
        label: "Status",
        placement: "leading",
        filterVariant: "select",
        options: INGESTION_STATUS_ORDER.map((status) => ({
          label: formatIngestionStatus(status),
          value: status,
          icon: <IngestionStatusIcon status={status} decorative />,
        })),
      },
    },
    {
      id: "title",
      accessorFn: (ingestion) => formatIngestionTitle(ingestion),
      enableColumnFilter: false,
      enableGrouping: false,
      enableHiding: false,
      meta: { label: "File", placement: "title" },
    },
    {
      id: "outcome",
      accessorFn: (ingestion) => summarizeIngestionOutcome(ingestion).summary,
      cell: ({ row }) => <OutcomeChip ingestion={row.original} />,
      enableColumnFilter: false,
      enableGrouping: false,
      enableSorting: false,
      meta: { label: "Outcome", placement: "property" },
    },
    {
      accessorKey: "source",
      cell: ({ row }) => (
        <Badge variant="property" title="Scanner">
          <ScanLine strokeWidth={1.5} aria-hidden="true" />
          {formatScannerSource(row.original.source)}
        </Badge>
      ),
      filterFn: (row, _columnId, filterValue: Array<string>) =>
        matchesSelectFilter(row.original.source, filterValue),
      meta: {
        label: "Scanner",
        placement: "property",
        filterVariant: "select",
        options: createScannerOptions(ingestions),
      },
    },
    {
      id: "size",
      accessorFn: (ingestion) => ingestion.importSource?.sizeBytes ?? -1,
      cell: ({ row }) =>
        row.original.importSource ? (
          <Badge variant="property" title="Size">
            <HardDrive strokeWidth={1.5} aria-hidden="true" />
            {formatFileSize(row.original.importSource.sizeBytes)}
          </Badge>
        ) : null,
      enableColumnFilter: false,
      enableGlobalFilter: false,
      enableGrouping: false,
      meta: { label: "Size", placement: "property" },
    },
    {
      id: "createdBy",
      accessorFn: (ingestion) => formatUserProfileReference(ingestion.createdBy, userProfileById),
      cell: ({ row }) => (
        <UserChip
          userId={row.original.createdBy}
          user={usersLoading ? undefined : (userProfileById.get(row.original.createdBy) ?? null)}
          labels={CREATOR_LABELS}
          title="Created by"
        />
      ),
      enableColumnFilter: false,
      meta: { label: "Created by", placement: "property" },
    },
    {
      accessorKey: "createdAt",
      sortFn: (rowA, rowB) => rowA.original.createdAt.getTime() - rowB.original.createdAt.getTime(),
      cell: ({ row }) => (
        <Badge variant="property" title={`Created ${formatDateTime(row.original.createdAt)}`}>
          <Clock3 strokeWidth={1.5} aria-hidden="true" />
          <span className="sr-only">Created</span>
          {formatShortDate(row.original.createdAt)}
        </Badge>
      ),
      enableColumnFilter: false,
      enableGlobalFilter: false,
      enableGrouping: false,
      meta: { label: "Created", placement: "property" },
    },
  ];
}
