"use client";

import { Button } from "@keyforge/ui/components/button";
import { Card } from "@keyforge/ui/components/card";
import { Input } from "@keyforge/ui/components/input";
import { Label } from "@keyforge/ui/components/label";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { CreateKeyModal } from "@/components/dashboard/create-key-modal";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { KeyTable } from "@/components/dashboard/key-table";
import { UsageChart } from "@/components/dashboard/usage-chart";
import { authClient } from "@/lib/auth-client";
import { openRazorpayCheckout } from "@/lib/razorpay";
import { client, orpc, queryClient } from "@/utils/orpc";

type DashboardProps = {
  session: typeof authClient.$Infer.Session;
};

export default function Dashboard({ session }: DashboardProps) {
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [workspaceName, setWorkspaceName] = useState("Acme Workspace");
  const [projectName, setProjectName] = useState("Primary API");
  const [revealedSecret, setRevealedSecret] = useState<{ rawKey: string; message: string } | null>(null);

  const workspaceListQuery = useQuery(orpc.workspaceList.queryOptions());

  const projectListQuery = useQuery({
    ...orpc.projectList.queryOptions({
      input: {
        workspaceId: selectedWorkspaceId,
      },
    }),
    enabled: selectedWorkspaceId.length > 0,
  });

  const apiKeyListQuery = useQuery({
    ...orpc.apiKeyList.queryOptions({
      input: {
        workspaceId: selectedWorkspaceId,
        projectId: selectedProjectId.length > 0 ? selectedProjectId : undefined,
      },
    }),
    enabled: selectedWorkspaceId.length > 0,
  });

  const usageOverviewQuery = useQuery({
    ...orpc.usageOverview.queryOptions({
      input: {
        workspaceId: selectedWorkspaceId,
        days: 14,
      },
    }),
    enabled: selectedWorkspaceId.length > 0,
  });

  const billingSummaryQuery = useQuery({
    ...orpc.billingWorkspaceSummary.queryOptions({
      input: {
        workspaceId: selectedWorkspaceId,
      },
    }),
    enabled: selectedWorkspaceId.length > 0,
  });

  const workspaceCreateMutation = useMutation({
    ...orpc.workspaceCreate.mutationOptions(),
    onSuccess: async (workspace) => {
      await client.projectCreate({
        workspaceId: workspace.id,
        name: projectName,
        environment: "live",
      });
      await queryClient.invalidateQueries();
      setSelectedWorkspaceId(workspace.id);
      toast.success("Workspace and default project created.");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const projectCreateMutation = useMutation({
    ...orpc.projectCreate.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success("Project created.");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const checkoutMutation = useMutation({
    ...orpc.billingCreateCheckout.mutationOptions(),
    onError: (error) => {
      toast.error(error.message);
    },
  });

  useEffect(() => {
    if (!workspaceListQuery.data || workspaceListQuery.data.length === 0) {
      return;
    }
    if (!selectedWorkspaceId) {
      setSelectedWorkspaceId(workspaceListQuery.data[0].workspaceId);
    }
  }, [workspaceListQuery.data, selectedWorkspaceId]);

  useEffect(() => {
    if (!projectListQuery.data || projectListQuery.data.length === 0) {
      setSelectedProjectId("");
      return;
    }
    const stillExists = projectListQuery.data.some((project) => project.id === selectedProjectId);
    if (!selectedProjectId || !stillExists) {
      setSelectedProjectId(projectListQuery.data[0].id);
    }
  }, [projectListQuery.data, selectedProjectId]);

  const workspaces = workspaceListQuery.data ?? [];
  const projects = projectListQuery.data ?? [];
  const keys = apiKeyListQuery.data ?? [];
  const usageOverview = usageOverviewQuery.data;
  const currentPlan = billingSummaryQuery.data?.workspace.plan ?? null;

  const canBootstrap = workspaceName.trim().length >= 2 && projectName.trim().length >= 2;

  const handleUpgrade = async (targetPlan: "pro" | "team") => {
    if (!selectedWorkspaceId) {
      return;
    }

    const checkout = await checkoutMutation.mutateAsync({
      workspaceId: selectedWorkspaceId,
      plan: targetPlan,
    });

    await openRazorpayCheckout({
      key: checkout.keyId,
      order_id: checkout.orderId,
      amount: Number(checkout.amount),
      currency: checkout.currency,
      name: "KeyForge",
      description: `Upgrade ${checkout.workspaceName} to ${checkout.requestedPlan.toUpperCase()}`,
      prefill: {
        name: session.user.name,
        email: session.user.email,
      },
      notes: {
        workspaceId: checkout.workspaceId,
        plan: checkout.requestedPlan,
      },
      theme: {
        color: "#111827",
      },
      handler: async () => {
        toast.success("Payment submitted. Waiting for webhook confirmation.");
        await queryClient.invalidateQueries();
      },
    });
  };

  if (workspaceListQuery.isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading dashboard...</div>;
  }

  if (workspaces.length === 0) {
    return (
      <main className="mx-auto w-full max-w-2xl p-6">
        <Card className="space-y-4 p-6">
          <div>
            <h1 className="text-xl font-semibold">Welcome to KeyForge</h1>
            <p className="text-sm text-muted-foreground">
              Create your first workspace and project to start issuing API keys.
            </p>
          </div>

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              workspaceCreateMutation.mutate({
                name: workspaceName.trim(),
              });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="workspace-name">Workspace name</Label>
              <Input
                id="workspace-name"
                value={workspaceName}
                onChange={(event) => setWorkspaceName(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-name">First project name</Label>
              <Input
                id="project-name"
                value={projectName}
                onChange={(event) => setProjectName(event.target.value)}
              />
            </div>

            <Button type="submit" disabled={!canBootstrap || workspaceCreateMutation.isPending}>
              {workspaceCreateMutation.isPending ? "Creating..." : "Create Workspace"}
            </Button>
          </form>
        </Card>
      </main>
    );
  }

  return (
    <main className="grid h-full grid-cols-1 gap-6 p-4 md:grid-cols-[280px_1fr] md:p-6">
      <DashboardSidebar
        workspaces={workspaces}
        selectedWorkspaceId={selectedWorkspaceId}
        currentPlan={currentPlan}
        onSelectWorkspace={setSelectedWorkspaceId}
        onUpgrade={handleUpgrade}
        upgradeLoading={checkoutMutation.isPending}
      />

      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h1 className="text-2xl font-semibold">Key Management</h1>
            <p className="text-sm text-muted-foreground">
              Generate, rotate, and revoke API keys with workspace-level controls.
            </p>
          </div>

          <div className="flex gap-2">
            <select
              value={selectedProjectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name} ({project.environment})
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                projectCreateMutation.mutate({
                  workspaceId: selectedWorkspaceId,
                  name: `Project ${projects.length + 1}`,
                  environment: "live",
                });
              }}
              disabled={projectCreateMutation.isPending}
            >
              Add Project
            </Button>
          </div>
        </div>

        {revealedSecret ? (
          <Card className="space-y-3 border-amber-300 bg-amber-50/80 p-4 dark:border-amber-700 dark:bg-amber-950/30">
            <div>
              <p className="font-medium">Store this API key now</p>
              <p className="text-xs text-muted-foreground">{revealedSecret.message}</p>
            </div>
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <Input readOnly value={revealedSecret.rawKey} className="font-mono" />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(revealedSecret.rawKey);
                  toast.success("API key copied.");
                }}
              >
                Copy
              </Button>
              <Button type="button" variant="ghost" onClick={() => setRevealedSecret(null)}>
                Dismiss
              </Button>
            </div>
          </Card>
        ) : null}

        <CreateKeyModal
          workspaceId={selectedWorkspaceId}
          projects={projects}
          selectedProjectId={selectedProjectId}
          onProjectChange={setSelectedProjectId}
          onKeyRevealed={setRevealedSecret}
        />

        <UsageChart
          title="Usage analytics (last 14 days)"
          points={usageOverview?.series ?? []}
          totals={
            usageOverview?.totals ?? {
              allowed: 0,
              rateLimited: 0,
              invalid: 0,
            }
          }
        />

        <KeyTable workspaceId={selectedWorkspaceId} rows={keys} onKeyRevealed={setRevealedSecret} />
      </section>
    </main>
  );
}
