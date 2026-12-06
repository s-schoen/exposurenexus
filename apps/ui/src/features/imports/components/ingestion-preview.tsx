import { useQuery } from "@tanstack/react-query";

import { DetailQueryBoundary } from "@/components/detail-query-boundary.tsx";
import { IngestionDetailContent } from "@/features/imports/components/ingestion-detail-content.tsx";
import { createIngestionByIDQueryOptions } from "@/features/imports/queries/ingestions.ts";

export function IngestionPreview({ ingestionId }: { ingestionId: string }) {
  const ingestion = useQuery(createIngestionByIDQueryOptions(ingestionId));

  return (
    <DetailQueryBoundary
      query={ingestion}
      title="Import details"
      errorTitle="Unable to load import"
      errorDescription="The selected import could not be loaded."
      missingMessage="This import doesn't exist or was deleted."
    >
      {(data) => <IngestionDetailContent ingestion={data} />}
    </DetailQueryBoundary>
  );
}
