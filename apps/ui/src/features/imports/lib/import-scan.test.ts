import { describe, expect, it } from "vitest";
import { ZodError } from "zod/v4";

import {
  IMPORT_FORBIDDEN_MESSAGE,
  IMPORT_NOT_ACCEPTED_MESSAGE,
  IMPORT_TOO_LARGE_MESSAGE,
  describeImportScanFailure,
} from "@/features/imports/lib/import-scan.ts";
import { APIError } from "@/lib/api-client.ts";

const message = (text: string) => ({ kind: "message", message: text });

describe("describeImportScanFailure", () => {
  it.each([
    ["a 400", new APIError(400, "Import source requires valid metadata"), IMPORT_TOO_LARGE_MESSAGE],
    ["a 403", new APIError(403, "Forbidden"), IMPORT_FORBIDDEN_MESSAGE],
    ["a 5xx", new APIError(500, "Boom"), "The server ran into a problem. Try again in a moment."],
    [
      "a network error",
      new TypeError("Failed to fetch"),
      "Couldn't reach the server. Check your connection and try again.",
    ],
  ])("explains %s on registration", (_, error, text) => {
    expect(describeImportScanFailure("register", error)).toEqual(message(text));
  });

  it.each([
    ["a 400", new APIError(400, "Bad length")],
    ["a 409", new APIError(409, "Import source is not an unused upload registration")],
  ])("says %s on upload wasn't imported", (_, error) => {
    expect(describeImportScanFailure("upload", error)).toEqual(
      message(IMPORT_NOT_ACCEPTED_MESSAGE),
    );
  });

  it.each([
    ["a 5xx", new APIError(502, "Bad gateway")],
    ["a network error", new TypeError("Failed to fetch")],
    ["an unreadable reply", new ZodError([])],
  ])("leaves the outcome of %s on upload open", (_, error) => {
    expect(describeImportScanFailure("upload", error)).toEqual({ kind: "uncertain" });
  });
});
