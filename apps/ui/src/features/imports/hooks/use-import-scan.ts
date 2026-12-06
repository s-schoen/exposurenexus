import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { ImportScanDialog } from "@/features/imports/components/import-scan-dialog.tsx";

/** Opens the import scan dialog and goes to the new import's page once the upload is accepted. */
export function useImportScan() {
  const navigate = useNavigate();

  return useCallback(async () => {
    const ingestionId = await ImportScanDialog.call({});

    if (ingestionId) {
      await navigate({ to: "/imports/$id", params: { id: ingestionId } });
    }
  }, [navigate]);
}
