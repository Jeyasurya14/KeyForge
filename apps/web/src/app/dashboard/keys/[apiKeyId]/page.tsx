import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@keyforge/ui/components/button";

import { authClient } from "@/lib/auth-client";

import { KeyDetailView } from "./view";

type KeyDetailPageProps = {
  params: Promise<{ apiKeyId: string }>;
  searchParams: Promise<{ workspaceId?: string }>;
};

export default async function KeyDetailPage({ params, searchParams }: KeyDetailPageProps) {
  const session = await authClient.getSession({
    fetchOptions: {
      headers: await headers(),
      throw: true,
    },
  });

  if (!session?.user) {
    redirect("/login");
  }

  const [{ apiKeyId }, { workspaceId }] = await Promise.all([params, searchParams]);

  if (!workspaceId) {
    redirect("/dashboard");
  }

  return (
    <main className="space-y-4 p-4 md:p-6">
      <Link href="/dashboard">
        <Button variant="outline">Back to dashboard</Button>
      </Link>
      <KeyDetailView workspaceId={workspaceId} apiKeyId={apiKeyId} />
    </main>
  );
}
