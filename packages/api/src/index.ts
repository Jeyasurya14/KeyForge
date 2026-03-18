import { ORPCError, os } from "@orpc/server";

import type { Context } from "./context";

export const o = os.$context<Context>();

export const publicProcedure = o;

const requireAuth = o.middleware(async ({ context, next }) => {
  if (!context.session?.user) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return next({
    context: {
      session: context.session,
      requestMeta: context.requestMeta,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireAuth);

export type AuthenticatedContext = {
  session: NonNullable<Context["session"]>;
  requestMeta: Context["requestMeta"];
};
