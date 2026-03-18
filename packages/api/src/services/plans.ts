import { ORPCError } from "@orpc/server";

export type WorkspacePlan = "free" | "pro" | "team";
export type PaidPlan = Exclude<WorkspacePlan, "free">;

export const PLAN_CONFIG = {
  free: {
    name: "Free",
    maxActiveKeys: 5,
    amountInPaise: 0,
  },
  pro: {
    name: "Pro",
    maxActiveKeys: 100,
    amountInPaise: 2_999_00,
  },
  team: {
    name: "Team",
    maxActiveKeys: 1_000,
    amountInPaise: 9_999_00,
  },
} as const satisfies Record<WorkspacePlan, { name: string; maxActiveKeys: number; amountInPaise: number }>;

const planRank: Record<WorkspacePlan, number> = {
  free: 0,
  pro: 1,
  team: 2,
};

export function assertPaidPlan(plan: WorkspacePlan): asserts plan is PaidPlan {
  if (plan === "free") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Free plan does not require checkout.",
    });
  }
}

export function canUpgradeTo(current: WorkspacePlan, target: WorkspacePlan) {
  return planRank[target] > planRank[current];
}
