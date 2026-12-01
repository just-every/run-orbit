import { Hono } from "hono";
import { z } from "zod";

import { OpportunitiesService } from "./service";

const recordIdSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const signalIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const nowQuerySchema = z.object({
  band: z.enum(["low", "medium", "high"]).optional(),
  ownerId: z.union([recordIdSchema, z.literal("unassigned")]).optional(),
  stageId: recordIdSchema.optional()
});

export function createOpportunityRoutes(service: OpportunitiesService) {
  const routes = new Hono();

  routes.get("/now", async (context) => {
    const query = nowQuerySchema.safeParse(context.req.query());
    if (!query.success) return context.json({ error: "Invalid NOW filter." }, 400);

    return context.json(await service.listNowView(query.data));
  });
  routes.get("/:id", async (context) => {
    const id = recordIdSchema.safeParse(context.req.param("id"));
    if (!id.success) return context.json({ error: "That opportunity does not exist." }, 404);

    const opportunity = await service.findDetail(id.data);
    return opportunity
      ? context.json({ opportunity })
      : context.json({ error: "That opportunity does not exist." }, 404);
  });

  routes.get("/:id/signals/:signalId", async (context) => {
    const id = recordIdSchema.safeParse(context.req.param("id"));
    const signalId = signalIdSchema.safeParse(context.req.param("signalId"));
    const signal = id.success && signalId.success ? await service.findSignalEvidence(id.data, signalId.data) : null;
    return signal
      ? context.json({ signal })
      : context.json({ error: "That signal is unavailable for this deal." }, 404);
  });

  return routes;
}
