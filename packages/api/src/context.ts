import { auth } from "@keyforge/auth";
import type { Context as ElysiaContext } from "elysia";

export type CreateContextOptions = {
  context: ElysiaContext;
};

export async function createContext({ context }: CreateContextOptions) {
  const session = await auth.api.getSession({
    headers: context.request.headers,
  });
  const forwardedFor = context.request.headers.get("x-forwarded-for");
  const requesterIp = forwardedFor?.split(",")[0]?.trim() ?? null;
  const userAgent = context.request.headers.get("user-agent");
  const requestId = context.request.headers.get("x-request-id") ?? crypto.randomUUID();

  return {
    session,
    requestMeta: {
      requestId,
      requesterIp,
      userAgent,
    },
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
