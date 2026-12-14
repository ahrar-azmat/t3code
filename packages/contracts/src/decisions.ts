import * as Schema from "effect/Schema";
import { ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const DecisionScope = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("environment") }),
  Schema.Struct({ kind: Schema.Literal("project"), projectId: ProjectId }),
  Schema.Struct({ kind: Schema.Literal("thread"), projectId: ProjectId, threadId: ThreadId }),
]);
export type DecisionScope = typeof DecisionScope.Type;

export const SavedDecision = Schema.Struct({
  id: TrimmedNonEmptyString,
  text: TrimmedNonEmptyString,
  expiresAt: Schema.NullOr(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 8_640_000_000_000_000 })),
  ),
});
export type SavedDecision = typeof SavedDecision.Type;

export const SavedDecisions = Schema.Record(TrimmedNonEmptyString, Schema.Array(SavedDecision));
export type SavedDecisions = typeof SavedDecisions.Type;

export const DecisionChange = Schema.Struct({
  scope: DecisionScope,
  previous: Schema.NullOr(SavedDecision),
  next: Schema.NullOr(SavedDecision),
}).check(
  Schema.makeFilter(
    ({ previous, next }) =>
      (previous === null ? next !== null : next === null || previous.id === next.id) ||
      "Choose a decision to change and keep its identity.",
  ),
);
export type DecisionChange = typeof DecisionChange.Type;

export function decisionScopeKey(scope: DecisionScope): string {
  switch (scope.kind) {
    case "environment":
      return "environment";
    case "project":
      return JSON.stringify([scope.projectId]);
    case "thread":
      return JSON.stringify([scope.projectId, scope.threadId]);
  }
}

export function decisionScopes(
  projectId: ProjectId,
  threadId: ThreadId,
): ReadonlyArray<DecisionScope> {
  return [
    { kind: "environment" },
    { kind: "project", projectId },
    { kind: "thread", projectId, threadId },
  ];
}

/** Compare the edited row, so two open panels can save unrelated decisions concurrently. */
export function applyDecisionChange(
  current: SavedDecisions,
  change: DecisionChange,
): SavedDecisions | null {
  const key = decisionScopeKey(change.scope);
  const items = current[key] ?? [];
  const { previous, next } = change;
  const id = previous?.id ?? next?.id;
  const item = items.find((row) => row.id === id);
  if (
    previous === null
      ? item !== undefined
      : item?.text !== previous.text || item.expiresAt !== previous.expiresAt
  )
    return null;
  const rows =
    next === null
      ? items.filter((row) => row.id !== id)
      : previous === null
        ? [...items, next]
        : items.map((row) => (row.id === id ? next : row));
  const updated = { ...current };
  if (rows.length === 0) delete updated[key];
  else updated[key] = rows;
  return updated;
}

export function applicableDecisions(
  decisions: SavedDecisions,
  projectId: ProjectId,
  threadId: ThreadId,
  now: number,
) {
  return decisionScopes(projectId, threadId).flatMap((scope) =>
    (decisions[decisionScopeKey(scope)] ?? []).map((decision) => ({
      scope,
      decision,
      expired: decision.expiresAt !== null && decision.expiresAt <= now,
    })),
  );
}
