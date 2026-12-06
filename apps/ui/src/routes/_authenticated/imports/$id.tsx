import { createFileRoute } from "@tanstack/react-router";

import { RecordNotFound } from "@/components/not-found-state.tsx";
import { ImportDetailPage, createIngestionByIDQueryOptions } from "@/features/imports";
import { loadRecord } from "@/lib/load-error.ts";

export const Route = createFileRoute("/_authenticated/imports/$id")({
  loader: ({ context, params }) =>
    loadRecord(context.queryClient.ensureQueryData(createIngestionByIDQueryOptions(params.id))),
  component: RouteComponent,
  notFoundComponent: NotFoundComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();

  return <ImportDetailPage ingestionId={id} />;
}

const list = { label: "Imports", to: "/imports" };

function NotFoundComponent() {
  return <RecordNotFound noun="import" list={list} />;
}
