import { z } from "zod";

import { publicProcedure } from "../index";
import { verifyApiKey } from "../services/verify-key";

const verifyInputSchema = z.object({
  apiKey: z.string().min(8),
  requestPath: z.string().optional(),
  requestMethod: z.string().optional(),
});

export const verifyRouter = {
  verifyApiKey: publicProcedure.input(verifyInputSchema).handler(async ({ context, input }) => {
    const result = await verifyApiKey({
      rawKey: input.apiKey,
      requestPath: input.requestPath,
      requestMethod: input.requestMethod,
      requesterIp: context.requestMeta.requesterIp,
      userAgent: context.requestMeta.userAgent,
    });

    return result;
  }),
};
