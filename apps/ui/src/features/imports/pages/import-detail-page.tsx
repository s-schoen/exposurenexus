import { useSuspenseQuery } from "@tanstack/react-query";
import { FileUp } from "lucide-react";

import { IngestionDetailContent } from "@/features/imports/components/ingestion-detail-content.tsx";
import { formatIngestionTitle } from "@/features/imports/lib/ingestion.ts";
import { createIngestionByIDQueryOptions } from "@/features/imports/queries/ingestions.ts";
import { usePageMeta } from "@/hooks/use-page-meta.tsx";

const breadcrumbs = [{ label: "Imports", to: "/imports" }];

export function ImportDetailPage({ ingestionId }: { ingestionId: string }) {
  const ingestion = useSuspenseQuery(createIngestionByIDQueryOptions(ingestionId));

  usePageMeta({
    title: formatIngestionTitle(ingestion.data),
    icon: FileUp,
    breadcrumbs,
  });

  return <IngestionDetailContent ingestion={ingestion.data} />;
}
