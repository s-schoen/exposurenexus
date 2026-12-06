import { Hono } from "hono";
import { z } from "zod/v4";

import { replyArray, replyObject } from "../lib/reply.js";
import { zValidator } from "../lib/validator.js";

import type { ContextVariables } from "../lib/hono-schema.js";
import type { RequireDomainPermission } from "../middleware/auth.js";
import type { Ingestions } from "@exposurenexus/backend/ingestions";

interface IngestionRouteDependencies {
  requireDomainPermission: RequireDomainPermission;
}

export function createIngestionRoute(
  ingestions: Pick<Ingestions, "list" | "get">,
  { requireDomainPermission }: IngestionRouteDependencies,
) {
  const ingestionRoute = new Hono<{ Variables: ContextVariables }>();

  ingestionRoute.get("/", requireDomainPermission("import", "read"), async (c) => {
    return replyArray(c, await ingestions.list());
  });

  ingestionRoute.get(
    "/:ingestionId",
    requireDomainPermission("import", "read"),
    zValidator("param", z.object({ ingestionId: z.uuidv4() })),
    async (c) => {
      const { ingestionId } = c.req.valid("param");
      return replyObject(c, await ingestions.get(ingestionId));
    },
  );

  return ingestionRoute;
}
