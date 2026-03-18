import { db } from "@keyforge/db";
import { apiKeyDoc } from "@keyforge/db/schema";
import { env } from "@keyforge/env/server";
import { eq } from "drizzle-orm";

import { openai } from "../clients/openai";
import { createId } from "./id";

type GenerateApiKeyDocsInput = {
  apiKeyId: string;
  workspaceName: string;
  projectName: string;
  keyName: string;
  mode: "live" | "test";
};

async function upsertPendingDoc(apiKeyId: string) {
  const existing = await db.query.apiKeyDoc.findFirst({
    where: eq(apiKeyDoc.apiKeyId, apiKeyId),
    columns: { id: true },
  });

  if (existing) {
    await db
      .update(apiKeyDoc)
      .set({
        status: "pending",
        errorMessage: null,
      })
      .where(eq(apiKeyDoc.apiKeyId, apiKeyId));
    return;
  }

  await db.insert(apiKeyDoc).values({
    id: createId("doc"),
    apiKeyId,
    status: "pending",
  });
}

export async function generateApiKeyDocs(input: GenerateApiKeyDocsInput) {
  await upsertPendingDoc(input.apiKeyId);

  const response = await openai.responses.create({
    model: env.OPENAI_MODEL,
    input: [
      {
        role: "system",
        content:
          "You generate concise API key documentation in markdown. Use sections: Overview, Authentication, Errors, Code Example.",
      },
      {
        role: "user",
        content: `Create API docs for key "${input.keyName}" in project "${input.projectName}" (workspace: "${input.workspaceName}", mode: ${input.mode}). Include security notes and 401/429 error handling.`,
      },
    ],
  });

  const markdown = response.output_text;

  await db
    .update(apiKeyDoc)
    .set({
      status: "completed",
      model: env.OPENAI_MODEL,
      markdown,
      errorMessage: null,
      lastGeneratedAt: new Date(),
    })
    .where(eq(apiKeyDoc.apiKeyId, input.apiKeyId));
}

export function queueApiKeyDocsGeneration(input: GenerateApiKeyDocsInput) {
  void generateApiKeyDocs(input).catch(async (error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown OpenAI error";
    await db
      .update(apiKeyDoc)
      .set({
        status: "failed",
        errorMessage: message,
      })
      .where(eq(apiKeyDoc.apiKeyId, input.apiKeyId));
    console.error("Failed to generate API key docs", {
      apiKeyId: input.apiKeyId,
      error,
    });
  });
}
