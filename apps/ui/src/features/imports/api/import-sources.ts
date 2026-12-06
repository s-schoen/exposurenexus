import {
  registerImportSourceDataReplySchema,
  submitImportSourceDataReplySchema,
} from "@exposurenexus/contracts/api";

import { apiRequest, parseErrorReply, parseObjectReply } from "@/lib/api-client.ts";

import type {
  RegisterImportSource,
  RegisterImportSourceDataReply,
  SubmitImportSourceDataReply,
} from "@exposurenexus/contracts/api";

/** Registers a scan file's metadata. The registration takes one upload attempt, even a failed one. */
export async function registerImportSource(
  payload: RegisterImportSource,
  signal?: AbortSignal,
): Promise<RegisterImportSourceDataReply> {
  const response = await apiRequest("/api/findings/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    throw await parseErrorReply(response);
  }

  return parseObjectReply(response, registerImportSourceDataReplySchema);
}

/** Uploads a registered file's bytes, which starts its ingestion. */
export async function uploadImportSource(
  importSourceId: string,
  file: Blob,
  signal?: AbortSignal,
): Promise<SubmitImportSourceDataReply> {
  const response = await apiRequest(`/api/findings/import/${importSourceId}/content`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
    signal,
  });

  if (!response.ok) {
    throw await parseErrorReply(response);
  }

  return parseObjectReply(response, submitImportSourceDataReplySchema);
}
