import type { ScopedThreadRef } from "@t3tools/contracts";
import { T } from "gt-react";
import { useQuietThreadProjection } from "~/state/entities";
import { ScrollArea } from "../ui/scroll-area";
import { DecisionsPanel } from "./DecisionsPanel";

export default function ThreadWorkPanel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const projection = useQuietThreadProjection(threadRef)?.projection;
  if (!projection)
    return (
      <p className="p-4 text-sm text-muted-foreground">
        <T>Waiting for thread details…</T>
      </p>
    );
  const latest = projection.messages.findLast(
    (message) => message.role === "user" && message.createdBy === "user",
  );
  return (
    <ScrollArea className="h-full min-h-0">
      <div className="mx-auto max-w-xl p-4">
        <DecisionsPanel
          key={projection.thread.projectId}
          threadRef={threadRef}
          projectId={projection.thread.projectId}
          latestMessage={latest?.text ?? ""}
        />
      </div>
    </ScrollArea>
  );
}
