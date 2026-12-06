import { ApplicationError } from "@exposurenexus/backend";
import { ingestionSchema, type Ingestion } from "@exposurenexus/contracts/model/ingestion";
import { ScannerSource } from "@exposurenexus/contracts/model/observation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";

import { createRequireDomainPermission } from "../middleware/auth.js";
import {
  annotateAuthenticatedUser,
  createTestApp,
  createTestUser,
  requireAuthenticatedUser,
} from "../test/app.js";
import { createIngestionRoute } from "./ingestions.js";

const objectReplySchema = z.strictObject({ correlationId: z.string(), data: ingestionSchema });
const arrayReplySchema = z.strictObject({
  correlationId: z.string(),
  data: z.strictObject({
    items: z.array(ingestionSchema),
    totalItems: z.number(),
    startIndex: z.number(),
    currentItemCount: z.number(),
  }),
});
const errorReplySchema = z.strictObject({
  correlationId: z.string(),
  status: z.number(),
  error: z.string(),
  reason: z.string().optional(),
});

describe("ingestion routes", () => {
  const user = createTestUser();
  const userHasPermission = vi.fn();
  const ingestions = { list: vi.fn(), get: vi.fn() };
  const ingestionId = "97ce97b1-e994-4787-895c-23489e5cd337";
  const completed: Ingestion = {
    id: ingestionId,
    source: ScannerSource.Trivy,
    status: "completed",
    failureCode: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    createdBy: user.id,
    processedAt: new Date("2026-12-01T10:00:05.000Z"),
    importSource: {
      id: "6b80ec81-bfa7-435c-b41e-8d14510b5ee2",
      originalFilename: "trivy.json",
      sizeBytes: 1234,
      mimeType: "application/json",
    },
    counts: {
      candidates: 9,
      skipped: 1,
      observations: 6,
      createdFindings: 2,
      updatedFindings: 2,
      reopenedFindings: 1,
      unresolvedAssets: 2,
      unresolvedFindings: 1,
    },
  };
  const legacy: Ingestion = {
    id: "0f8c5f63-2f43-4c1b-9d62-4c4d8a1a9b10",
    source: "legacy-scanner",
    status: "pending",
    failureCode: null,
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    createdBy: user.id,
    processedAt: null,
    importSource: null,
    counts: null,
  };

  function createApp() {
    return createTestApp({
      annotateAuth: annotateAuthenticatedUser(user),
      requireAuth: requireAuthenticatedUser,
      ingestionRoute: createIngestionRoute(ingestions, {
        requireDomainPermission: createRequireDomainPermission(userHasPermission),
      }),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    userHasPermission.mockResolvedValue(true);
  });

  it("lists ingestions in the order the capability returns them", async () => {
    ingestions.list.mockResolvedValue([completed, legacy]);

    const response = await createApp().request("/api/ingestions", {
      headers: { "X-Request-Id": "list" },
    });

    expect(response.status).toBe(200);
    expect(arrayReplySchema.parse(await response.json())).toEqual({
      correlationId: "list",
      data: { items: [completed, legacy], totalItems: 2, startIndex: 0, currentItemCount: 2 },
    });
    expect(userHasPermission).toHaveBeenCalledWith(user.id, { import: ["read"] });
  });

  it("returns one ingestion", async () => {
    ingestions.get.mockResolvedValue(completed);

    const response = await createApp().request(`/api/ingestions/${ingestionId}`, {
      headers: { "X-Request-Id": "get" },
    });

    expect(response.status).toBe(200);
    expect(objectReplySchema.parse(await response.json())).toEqual({
      correlationId: "get",
      data: completed,
    });
    expect(ingestions.get).toHaveBeenCalledExactlyOnceWith(ingestionId);
  });

  it("returns 404 in the error envelope for an unknown ingestion", async () => {
    ingestions.get.mockRejectedValue(
      new ApplicationError({
        code: "ingestion.not_found",
        kind: "missing",
        message: "Ingestion does not exist",
        details: { ingestionId },
      }),
    );

    const response = await createApp().request(`/api/ingestions/${ingestionId}`);

    expect(response.status).toBe(404);
    expect(errorReplySchema.parse(await response.json())).toMatchObject({ status: 404 });
  });

  it("returns 400 in the error envelope for a malformed id", async () => {
    const response = await createApp().request("/api/ingestions/not-a-uuid");

    expect(response.status).toBe(400);
    expect(errorReplySchema.parse(await response.json())).toMatchObject({ status: 400 });
    expect(ingestions.get).not.toHaveBeenCalled();
  });

  it.each(["/api/ingestions", `/api/ingestions/${ingestionId}`])(
    "returns 403 without import:read for %s",
    async (url) => {
      userHasPermission.mockResolvedValue(false);

      const response = await createApp().request(url);

      expect(response.status).toBe(403);
      expect(errorReplySchema.parse(await response.json())).toMatchObject({ status: 403 });
      expect(userHasPermission).toHaveBeenCalledWith(user.id, { import: ["read"] });
      expect(ingestions.list).not.toHaveBeenCalled();
      expect(ingestions.get).not.toHaveBeenCalled();
    },
  );
});
