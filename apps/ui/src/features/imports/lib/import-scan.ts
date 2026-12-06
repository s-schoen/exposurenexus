import { APIError } from "@/lib/api-client.ts";
import { formatLoadError } from "@/lib/format.ts";

/** The step of an import scan that failed: registering the file, or uploading its bytes. */
export type ImportScanStep = "register" | "upload";

/**
 * What an import scan dialog says about a failed attempt. `uncertain` means the server may have
 * accepted the upload, so the dialog points to Imports before a retry duplicates the results.
 */
export type ImportScanError = { kind: "message"; message: string } | { kind: "uncertain" };

export const IMPORT_TOO_LARGE_MESSAGE = "This file is larger than the server's upload limit.";
export const IMPORT_FORBIDDEN_MESSAGE = "You don't have permission to import scans.";
export const IMPORT_NOT_ACCEPTED_MESSAGE = "The file wasn't imported. You can try again.";

export function describeImportScanFailure(step: ImportScanStep, error: unknown): ImportScanError {
  const status = error instanceof APIError ? error.statusCode : null;

  if (step === "register") {
    // The dialog builds every other field validly, so a 400 here means the file is too large.
    if (status === 400) return { kind: "message", message: IMPORT_TOO_LARGE_MESSAGE };
    if (status === 403) return { kind: "message", message: IMPORT_FORBIDDEN_MESSAGE };
    return { kind: "message", message: formatLoadError(error) };
  }

  // A 4xx means the server turned the upload down. A network error, a 5xx or an unreadable reply
  // leaves open whether it was accepted.
  if (status !== null && status >= 400 && status < 500) {
    return { kind: "message", message: IMPORT_NOT_ACCEPTED_MESSAGE };
  }
  return { kind: "uncertain" };
}
