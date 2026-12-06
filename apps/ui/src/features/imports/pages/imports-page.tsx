import { FileUp, Upload } from "lucide-react";
import { lazy, useMemo } from "react";

import { DetailPeek } from "@/components/detail-peek.tsx";
import { IngestionList } from "@/features/imports/components/ingestion-list/index.tsx";
import { useImportScan } from "@/features/imports/hooks/use-import-scan.ts";
import { useIngestionTableSearchState } from "@/features/imports/hooks/use-ingestion-table-search-state.ts";
import { usePageMeta } from "@/hooks/use-page-meta.tsx";
import { useSelectedSearchParam } from "@/hooks/use-selected-search-param.ts";

import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

const IngestionPreview = lazy(() =>
  import("@/features/imports/components/ingestion-preview.tsx").then((module) => ({
    default: module.IngestionPreview,
  })),
);

interface ImportsPageProps {
  search?: Record<string, unknown>;
  selected?: string;
}

export function ImportsPage({ search = {}, selected }: ImportsPageProps) {
  const { filterState, onFilterStateChange, grouping, onGroupingChange } =
    useIngestionTableSearchState({ search });
  const selectedSearch = useSelectedSearchParam<Ingestion>({
    selectedId: selected,
    to: "/imports",
    getId: (ingestion) => ingestion.id,
  });

  const importScan = useImportScan();
  const actions = useMemo(
    () => [
      {
        label: "Import scan",
        icon: Upload,
        onClick: () => {
          void importScan();
        },
      },
    ],
    [importScan],
  );

  usePageMeta({ title: "Imports", icon: FileUp, actions });

  return (
    <>
      <IngestionList
        grouping={grouping}
        onGroupingChange={onGroupingChange}
        filterState={filterState}
        onFilterStateChange={onFilterStateChange}
        selectedIngestionId={selectedSearch.selectedId}
        onSelectIngestion={(ingestion) => {
          void selectedSearch.selectRow(ingestion);
        }}
      />
      <DetailPeek
        selectedId={selectedSearch.selectedId}
        label="Import details"
        getFullPageHref={(id) => `/imports/${id}`}
        onClose={() => {
          void selectedSearch.clearSelected();
        }}
      >
        {(id) => <IngestionPreview ingestionId={id} />}
      </DetailPeek>
    </>
  );
}
