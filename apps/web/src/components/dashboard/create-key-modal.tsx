"use client";

import { Button } from "@keyforge/ui/components/button";
import { Card } from "@keyforge/ui/components/card";
import { Input } from "@keyforge/ui/components/input";
import { Label } from "@keyforge/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { queryClient, orpc } from "@/utils/orpc";

type ProjectItem = {
  id: string;
  name: string;
  environment: "live" | "test";
};

type CreateKeyModalProps = {
  workspaceId: string;
  projects: ProjectItem[];
  selectedProjectId: string | null;
  onProjectChange: (projectId: string) => void;
  onKeyRevealed: (payload: { rawKey: string; message: string }) => void;
};

export function CreateKeyModal(props: CreateKeyModalProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("Production API Key");
  const [rateLimitPerMinute, setRateLimitPerMinute] = useState(60);

  const createKeyMutation = useMutation({
    ...orpc.apiKeyCreate.mutationOptions(),
    onSuccess: (data) => {
      props.onKeyRevealed({
        rawKey: data.rawKey,
        message: data.message,
      });
      toast.success("API key generated.");
      setOpen(false);
      void queryClient.invalidateQueries();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  if (props.projects.length === 0) {
    return (
      <Card className="p-4">
        <p className="font-medium">Create a project before generating API keys.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Button type="button" onClick={() => setOpen((value) => !value)}>
        {open ? "Close Key Form" : "Create API Key"}
      </Button>

      {open ? (
        <Card className="p-4">
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const projectId = props.selectedProjectId ?? props.projects[0]?.id;
              if (!projectId) {
                toast.error("Select a project.");
                return;
              }
              createKeyMutation.mutate({
                workspaceId: props.workspaceId,
                projectId,
                name,
                rateLimitPerMinute,
              });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="api-key-name">Key name</Label>
              <Input
                id="api-key-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Production API Key"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="api-key-project">Project</Label>
              <select
                id="api-key-project"
                value={props.selectedProjectId ?? props.projects[0]?.id}
                onChange={(event) => props.onProjectChange(event.target.value)}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {props.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name} ({project.environment})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="api-key-rate-limit">Rate limit per minute</Label>
              <Input
                id="api-key-rate-limit"
                type="number"
                min={1}
                max={10000}
                value={rateLimitPerMinute}
                onChange={(event) => setRateLimitPerMinute(Number(event.target.value))}
              />
            </div>

            <div className="flex items-end justify-end">
              <Button type="submit" disabled={createKeyMutation.isPending}>
                {createKeyMutation.isPending ? "Creating..." : "Generate Key"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
