import { useState } from "react";
import {
  EnvironmentId,
  ProjectId,
  ThreadId,
  applyDecisionChange,
  type SavedDecisions,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { DecisionList } from "./DecisionsPanel";

it("keeps a promoted message in its chosen scope and requires confirmation to revoke", async () => {
  const threadRef = { environmentId: EnvironmentId.make("local"), threadId: ThreadId.make("t1") };
  const projectId = ProjectId.make("sample");
  function Panel() {
    const [decisions, setDecisions] = useState<SavedDecisions>({});
    return (
      <div className="w-96">
        <DecisionList
          threadRef={threadRef}
          projectId={projectId}
          editable
          decisions={decisions}
          latestMessage="Run the focused checks first."
          save={async (change) => {
            const next = applyDecisionChange(decisions, change);
            if (next) setDecisions(next);
            return next !== null;
          }}
        />
      </div>
    );
  }
  await using screen = await render(<Panel />, { router: false }); // Standalone form, no navigation.
  const button = (name: string) => screen.getByRole("button", { name, exact: true });
  await userEvent.click(button("Add decision"));
  await expect.element(button("Thread")).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(button("Project"));
  await userEvent.click(button("Use my last message"));
  await userEvent.click(button("Save decision"));
  await expect.element(screen.getByText("Run the focused checks first.")).toBeVisible();
  await userEvent.click(button("Edit decision"));
  await expect.element(button("Project")).toHaveAttribute("aria-pressed", "true");
  await userEvent.fill(
    screen.getByRole("textbox", { name: "Decision" }),
    "Only check changed files.",
  );
  await userEvent.click(button("Save decision"));
  await userEvent.click(button("Revoke decision"));
  await userEvent.click(button("Cancel"));
  await expect.element(screen.getByText("Only check changed files.")).toBeVisible();
  await userEvent.click(button("Revoke decision"));
  await userEvent.click(button("Revoke"));
  await expect.element(screen.getByText("No decisions apply to this thread yet.")).toBeVisible();
});
