import { ingestionSchema } from "@exposurenexus/contracts/model/ingestion";

import {
  apiRequest,
  parseArrayReply,
  parseErrorReply,
  parseObjectReply,
} from "@/lib/api-client.ts";

import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

export async function listIngestions(): Promise<Array<Ingestion>> {
  const response = await apiRequest("/api/ingestions", { method: "GET" });

  if (!response.ok) {
    throw await parseErrorReply(response);
  }

  return parseArrayReply(response, ingestionSchema);
}

export async function getIngestionByID(id: string): Promise<Ingestion> {
  const response = await apiRequest(`/api/ingestions/${id}`, { method: "GET" });

  if (!response.ok) {
    throw await parseErrorReply(response);
  }

  return parseObjectReply(response, ingestionSchema);
}
