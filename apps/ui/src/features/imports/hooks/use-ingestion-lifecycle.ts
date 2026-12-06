import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { registerImportSource, uploadImportSource } from "@/features/imports/api/import-sources.ts";
import { describeImportScanFailure } from "@/features/imports/lib/import-scan.ts";
import { createListIngestionsQueryOptions } from "@/features/imports/queries/ingestions.ts";

import type { ImportScanError, ImportScanStep } from "@/features/imports/lib/import-scan.ts";
import type { ScannerSource } from "@exposurenexus/contracts/model/observation";

export interface ImportScan {
  source: ScannerSource;
  file: File;
}

export type ImportScanResult =
  | { status: "submitted"; ingestionId: string }
  | { status: "cancelled" }
  | { status: "failed"; error: ImportScanError };

export interface IngestionLifecycleActions {
  /**
   * Registers a scan file, then uploads it, which starts an ingestion. Every call registers again:
   * a registration is consumed by its first upload attempt, even a failed or aborted one. The
   * dialog shows failures inline, so this hook doesn't toast.
   */
  importScan: (scan: ImportScan, signal: AbortSignal) => Promise<ImportScanResult>;
}

export function useIngestionLifecycle(): IngestionLifecycleActions {
  const queryClient = useQueryClient();

  return useMemo(() => {
    const invalidateIngestionList = () =>
      queryClient.invalidateQueries({
        queryKey: createListIngestionsQueryOptions().queryKey,
        exact: true,
      });

    return {
      async importScan({ source, file }, signal) {
        let step: ImportScanStep = "register";
        try {
          const { importSourceId } = await registerImportSource(
            {
              source,
              originalFilename: file.name,
              sizeBytes: file.size,
              ...(file.type ? { mimeType: file.type } : {}),
            },
            signal,
          );
          step = "upload";
          const { ingestionId } = await uploadImportSource(importSourceId, file, signal);
          await invalidateIngestionList();
          return { status: "submitted", ingestionId };
        } catch (error) {
          if (signal.aborted) {
            // The server may have accepted the upload before the abort; the list shows it if so.
            if (step === "upload") void invalidateIngestionList();
            return { status: "cancelled" };
          }
          console.error(error);
          return { status: "failed", error: describeImportScanFailure(step, error) };
        }
      },
    };
  }, [queryClient]);
}
