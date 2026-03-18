import { cors } from "@elysiajs/cors";
import { createContext } from "@keyforge/api/context";
import { appRouter } from "@keyforge/api/routers/index";
import { createWebhookEventId, processRazorpayWebhook } from "@keyforge/api/services/billing";
import { verifyApiKey } from "@keyforge/api/services/verify-key";
import { auth } from "@keyforge/auth";
import { env } from "@keyforge/env/server";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { ORPCError, onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { Elysia, t } from "elysia";

const rpcHandler = new RPCHandler(appRouter, {
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

const apiHandler = new OpenAPIHandler(appRouter, {
  plugins: [
    new OpenAPIReferencePlugin({
      schemaConverters: [new ZodToJsonSchemaConverter()],
    }),
  ],
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

const verifyBodySchema = t.Object({
  apiKey: t.String({ minLength: 8 }),
  requestPath: t.Optional(t.String()),
  requestMethod: t.Optional(t.String()),
});

export const app = new Elysia()
  .use(
    cors({
      origin: env.CORS_ORIGIN,
      methods: ["GET", "POST", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "X-Forwarded-For"],
      credentials: true,
    }),
  )
  .all("/api/auth/*", async (context) => {
    const { request, status } = context;
    if (["POST", "GET"].includes(request.method)) {
      return auth.handler(request);
    }
    return status(405);
  })
  .post(
    "/v1/verify",
    async ({ body, request, set }) => {
      const forwardedFor = request.headers.get("x-forwarded-for");
      const requesterIp = forwardedFor?.split(",")[0]?.trim() ?? null;
      const userAgent = request.headers.get("user-agent");

      const result = await verifyApiKey({
        rawKey: body.apiKey,
        requestPath: body.requestPath,
        requestMethod: body.requestMethod,
        requesterIp,
        userAgent,
      });

      if (!result.valid) {
        set.status = result.reason === "RATE_LIMITED" ? 429 : 401;
      }

      return result;
    },
    {
      body: verifyBodySchema,
    },
  )
  .post(
    "/v1/billing/razorpay/webhook",
    async ({ request, set }) => {
      try {
        const rawBody = await request.text();
        const signature = request.headers.get("x-razorpay-signature");
        const headerEventId = request.headers.get("x-razorpay-event-id");
        const providerEventId = createWebhookEventId(rawBody, headerEventId);

        await processRazorpayWebhook({
          rawBody,
          signature,
          providerEventId,
        });

        set.status = 200;
        return {
          ok: true,
        };
      } catch (error) {
        if (error instanceof ORPCError) {
          set.status = 400;
          return {
            ok: false,
            message: error.message,
          };
        }

        const message = error instanceof Error ? error.message : "Webhook processing failed.";
        set.status = 500;
        return {
          ok: false,
          message,
        };
      }
    },
    {
      parse: "none",
    },
  )
  .all(
    "/rpc*",
    async (context) => {
      const { response } = await rpcHandler.handle(context.request, {
        prefix: "/rpc",
        context: await createContext({ context }),
      });
      return response ?? new Response("Not Found", { status: 404 });
    },
    {
      parse: "none",
    },
  )
  .all(
    "/api-reference*",
    async (context) => {
      const { response } = await apiHandler.handle(context.request, {
        prefix: "/api-reference",
        context: await createContext({ context }),
      });
      return response ?? new Response("Not Found", { status: 404 });
    },
    {
      parse: "none",
    },
  )
  .get("/", () => "OK");
