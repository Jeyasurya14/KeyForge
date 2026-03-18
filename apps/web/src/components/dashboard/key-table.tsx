"use client";

import { Button } from "@keyforge/ui/components/button";
import { Card } from "@keyforge/ui/components/card";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { queryClient, orpc } from "@/utils/orpc";

type ApiKeyRow = {
  id: string;
  name: string;
  keyPrefix: string;
  keyPreview: string;
  status: "active" | "revoked" | "rotated";
  rateLimitPerMinute: number;
  lastUsedAt: Date | null;
  createdAt: Date;
};

type KeyTableProps = {
  workspaceId: string;
  rows: ApiKeyRow[];
  onKeyRevealed: (payload: { rawKey: string; message: string }) => void;
};

function formatDate(input: Date | null) {
  if (!input) {
    return "-";
  }
  return new Date(input).toLocaleString();
}

export function KeyTable({ workspaceId, rows, onKeyRevealed }: KeyTableProps) {
  const revokeMutation = useMutation({
    ...orpc.apiKeyRevoke.mutationOptions(),
    onSuccess: () => {
      toast.success("API key revoked.");
      void queryClient.invalidateQueries();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const rotateMutation = useMutation({
    ...orpc.apiKeyRotate.mutationOptions(),
    onSuccess: (data) => {
      onKeyRevealed({
        rawKey: data.rawKey,
        message: data.message,
      });
      toast.success("API key rotated.");
      void queryClient.invalidateQueries();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border text-sm">
          <thead className="bg-muted/40">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Name</th>
              <th className="px-4 py-3 text-left font-semibold">Prefix</th>
              <th className="px-4 py-3 text-left font-semibold">Preview</th>
              <th className="px-4 py-3 text-left font-semibold">Status</th>
              <th className="px-4 py-3 text-left font-semibold">RPM</th>
              <th className="px-4 py-3 text-left font-semibold">Last used</th>
              <th className="px-4 py-3 text-left font-semibold">Created</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3 font-medium">{row.name}</td>
                <td className="px-4 py-3">{row.keyPrefix}</td>
                <td className="px-4 py-3 font-mono">{row.keyPreview}</td>
                <td className="px-4 py-3 capitalize">{row.status}</td>
                <td className="px-4 py-3">{row.rateLimitPerMinute}</td>
                <td className="px-4 py-3">{formatDate(row.lastUsedAt)}</td>
                <td className="px-4 py-3">{formatDate(row.createdAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <a href={`/dashboard/keys/${row.id}?workspaceId=${workspaceId}`}>
                      <Button size="sm" variant="outline">
                        Details
                      </Button>
                    </a>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={row.status !== "active" || rotateMutation.isPending}
                      onClick={() => {
                        rotateMutation.mutate({
                          workspaceId,
                          apiKeyId: row.id,
                        });
                      }}
                    >
                      Rotate
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={row.status !== "active" || revokeMutation.isPending}
                      onClick={() => {
                        revokeMutation.mutate({
                          workspaceId,
                          apiKeyId: row.id,
                        });
                      }}
                    >
                      Revoke
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-center text-muted-foreground" colSpan={8}>
                  No API keys found for this project.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
