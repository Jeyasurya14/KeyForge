"use client";

import { Button } from "@keyforge/ui/components/button";
import { Card } from "@keyforge/ui/components/card";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { UsageChart } from "@/components/dashboard/usage-chart";
import { queryClient, orpc } from "@/utils/orpc";

type KeyDetailViewProps = {
  workspaceId: string;
  apiKeyId: string;
};

export function KeyDetailView({ workspaceId, apiKeyId }: KeyDetailViewProps) {
  const keyDetailQuery = useQuery(
    orpc.apiKeyDetail.queryOptions({
      input: {
        workspaceId,
        apiKeyId,
      },
    }),
  );

  const usageByKeyQuery = useQuery(
    orpc.usageByKey.queryOptions({
      input: {
        workspaceId,
        apiKeyId,
        days: 14,
      },
    }),
  );

  const regenerateDocsMutation = useMutation({
    ...orpc.apiKeyRegenerateDocs.mutationOptions(),
    onSuccess: async () => {
      toast.success("Documentation generation queued.");
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  if (keyDetailQuery.isLoading) {
    return <div className="text-sm text-muted-foreground">Loading key details...</div>;
  }

  if (!keyDetailQuery.data) {
    return <div className="text-sm text-muted-foreground">Key not found.</div>;
  }

  const detail = keyDetailQuery.data;
  const usageSeries = usageByKeyQuery.data?.series ?? [];
  const usageTotals = usageSeries.reduce(
    (acc, point) => {
      acc.allowed += point.allowed;
      acc.rateLimited += point.rateLimited;
      acc.invalid += point.invalid;
      return acc;
    },
    { allowed: 0, rateLimited: 0, invalid: 0 },
  );

  return (
    <section className="space-y-4">
      <Card className="space-y-2 p-4">
        <h1 className="text-xl font-semibold">{detail.key.name}</h1>
        <p className="text-xs text-muted-foreground">
          {detail.key.keyPrefix} {detail.key.keyPreview} · {detail.key.project.name} ({detail.key.project.environment}
          )
        </p>
        <p className="text-sm">
          Status: <span className="capitalize">{detail.key.status}</span>
        </p>
        <p className="text-sm text-muted-foreground">Rate limit: {detail.key.rateLimitPerMinute} requests/minute</p>
      </Card>

      <UsageChart title="This key usage (last 14 days)" points={usageSeries} totals={usageTotals} />

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">AI-generated API docs</h2>
            <p className="text-xs text-muted-foreground">
              Status: {detail.docs?.status ?? "pending"} {detail.docs?.model ? `· ${detail.docs.model}` : ""}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              regenerateDocsMutation.mutate({
                workspaceId,
                apiKeyId,
              })
            }
            disabled={regenerateDocsMutation.isPending}
          >
            {regenerateDocsMutation.isPending ? "Queueing..." : "Regenerate Docs"}
          </Button>
        </div>

        {detail.docs?.errorMessage ? (
          <p className="rounded-md border border-red-400 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-200">
            {detail.docs.errorMessage}
          </p>
        ) : null}

        <article className="max-h-[420px] overflow-auto rounded-md border bg-muted/20 p-4">
          <pre className="whitespace-pre-wrap text-xs">{detail.docs?.markdown ?? "Documentation pending..."}</pre>
        </article>
      </Card>

      <Card className="p-4">
        <h2 className="text-base font-semibold">Recent requests</h2>
        <div className="mt-2 space-y-2">
          {detail.recentUsage.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
            >
              <p>
                {entry.requestMethod ?? "GET"} {entry.requestPath ?? "/"}
              </p>
              <p className="capitalize">{entry.status.replace("_", " ")}</p>
              <p className="text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</p>
            </div>
          ))}
          {detail.recentUsage.length === 0 ? (
            <p className="text-xs text-muted-foreground">No usage logs yet for this key.</p>
          ) : null}
        </div>
      </Card>
    </section>
  );
}
