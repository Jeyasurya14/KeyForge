"use client";

import { Button } from "@keyforge/ui/components/button";
import { Card } from "@keyforge/ui/components/card";

type WorkspaceItem = {
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  plan: "free" | "pro" | "team";
  role: "owner" | "admin" | "member" | "billing";
};

type DashboardSidebarProps = {
  workspaces: WorkspaceItem[];
  selectedWorkspaceId: string;
  currentPlan: "free" | "pro" | "team" | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onUpgrade: (targetPlan: "pro" | "team") => void;
  upgradeLoading?: boolean;
};

const planBadgeClass: Record<"free" | "pro" | "team", string> = {
  free: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200",
  pro: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200",
  team: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-200",
};

export function DashboardSidebar(props: DashboardSidebarProps) {
  return (
    <aside className="space-y-4">
      <Card className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Workspaces</p>
        <div className="mt-3 space-y-2">
          {props.workspaces.map((workspace) => {
            const selected = props.selectedWorkspaceId === workspace.workspaceId;
            return (
              <button
                key={workspace.workspaceId}
                type="button"
                onClick={() => props.onSelectWorkspace(workspace.workspaceId)}
                className={`w-full rounded-md border px-3 py-2 text-left transition ${
                  selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{workspace.workspaceName}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] capitalize ${planBadgeClass[workspace.plan]}`}
                  >
                    {workspace.plan}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">@{workspace.workspaceSlug}</p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Plan Upgrade</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Current plan: <span className="font-medium capitalize text-foreground">{props.currentPlan ?? "free"}</span>
        </p>

        <div className="mt-3 space-y-2">
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            disabled={props.upgradeLoading || props.currentPlan === "pro" || props.currentPlan === "team"}
            onClick={() => props.onUpgrade("pro")}
          >
            Upgrade to Pro
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            disabled={props.upgradeLoading || props.currentPlan === "team"}
            onClick={() => props.onUpgrade("team")}
          >
            Upgrade to Team
          </Button>
        </div>
      </Card>
    </aside>
  );
}
