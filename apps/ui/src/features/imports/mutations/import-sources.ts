import { useMutation } from "@tanstack/react-query";

import { registerImportSource, uploadImportSource } from "@/features/imports/api/import-sources.ts";

import type { RegisterImportSource } from "@exposurenexus/contracts/api";

export function useRegisterImportSourceMutation() {
  return useMutation({
    mutationFn: ({ payload, signal }: { payload: RegisterImportSource; signal?: AbortSignal }) =>
      registerImportSource(payload, signal),
  });
}

export function useUploadImportSourceMutation() {
  return useMutation({
    mutationFn: ({
      importSourceId,
      file,
      signal,
    }: {
      importSourceId: string;
      file: Blob;
      signal?: AbortSignal;
    }) => uploadImportSource(importSourceId, file, signal),
  });
}
