import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FileUp, Upload } from "lucide-react";
import { useMemo } from "react";

import { DataList } from "@/components/data-list/data-list.tsx";
import { DataListEmpty } from "@/components/data-list/empty-state.tsx";
import { Button } from "@/components/ui/button.tsx";
import { createIngestionColumns } from "@/features/imports/components/ingestion-list/columns.tsx";
import { IngestionStatusIcon } from "@/features/imports/components/ingestion-status.tsx";
import { useImportScan } from "@/features/imports/hooks/use-import-scan.ts";
import { INGESTION_STATUS_ORDER, formatIngestionStatus } from "@/features/imports/lib/ingestion.ts";
import { formatScannerSource } from "@/features/imports/lib/scanner-source.ts";
import { createListIngestionsQueryOptions } from "@/features/imports/queries/ingestions.ts";
import { createListUsersQueryOptions, createUserProfileById } from "@/features/users";

import type { DataTableFilterState, GroupingOption } from "@/components/data-table/types.ts";
import type { Ingestion, IngestionStatus } from "@exposurenexus/contracts/model/ingestion";

const groupingOptions: Array<GroupingOption> = [
  {
    id: "status",
    label: "Status",
    formatValue: (value) => formatIngestionStatus(value as IngestionStatus),
    renderIcon: (value) => <IngestionStatusIcon status={value as IngestionStatus} decorative />,
    compareValues: (left, right) =>
      INGESTION_STATUS_ORDER.indexOf(left as IngestionStatus) -
      INGESTION_STATUS_ORDER.indexOf(right as IngestionStatus),
  },
  {
    id: "source",
    label: "Scanner",
    formatValue: (value) => formatScannerSource(String(value)),
  },
];

interface IngestionListProps {
  grouping?: string;
  onGroupingChange?: (grouping: string | undefined) => void;
  filterState?: DataTableFilterState;
  onFilterStateChange?: (state: DataTableFilterState) => void;
  selectedIngestionId?: string;
  onSelectIngestion?: (ingestion: Ingestion) => void;
}

export function IngestionList({
  grouping,
  onGroupingChange,
  filterState,
  onFilterStateChange,
  selectedIngestionId,
  onSelectIngestion,
}: IngestionListProps) {
  const navigate = useNavigate();
  const importScan = useImportScan();
  const ingestionsQuery = useSuspenseQuery(createListIngestionsQueryOptions());
  // Without `user:read` the creator falls back to the unknown-user label.
  const usersQuery = useQuery(createListUsersQueryOptions());
  const userProfileById = useMemo(() => createUserProfileById(usersQuery.data), [usersQuery.data]);
  const columns = useMemo(
    () => createIngestionColumns(ingestionsQuery.data, userProfileById, usersQuery.isPending),
    [ingestionsQuery.data, userProfileById, usersQuery.isPending],
  );

  return (
    <DataList
      label="Imports"
      columns={columns}
      query={ingestionsQuery}
      getRowId={(ingestion) => ingestion.id}
      getRowHref={(ingestion) => `/imports/${ingestion.id}`}
      groupingOptions={groupingOptions}
      grouping={grouping}
      onGroupingChange={onGroupingChange}
      filterState={filterState}
      onFilterStateChange={onFilterStateChange}
      onRowClick={onSelectIngestion}
      onRowDoubleClick={(ingestion) => {
        void navigate({ to: "/imports/$id", params: { id: ingestion.id } });
      }}
      isRowActive={(ingestion) => ingestion.id === selectedIngestionId}
      emptyState={
        <DataListEmpty icon={FileUp} message="No imports yet.">
          <Button variant="outline" onClick={() => void importScan()}>
            <Upload />
            Import scan
          </Button>
        </DataListEmpty>
      }
    />
  );
}
