import { useAtomValue } from "@effect/atom-react";
import { useState } from "react";
import { T, useGT, Var } from "gt-react";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import {
  AuthOrchestrationOperateScope,
  AuthSettingsWriteScope,
  applicableDecisions,
  decisionScopes,
  decisionScopeKey,
  type DecisionChange,
  type DecisionScope,
  type ProjectId,
  type SavedDecision,
  type SavedDecisions,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useNowMinute } from "~/hooks/useNowMinute";
import { randomUUID } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Input } from "../ui/input";

interface Props {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly latestMessage: string;
}

export function DecisionsPanel(props: Props) {
  const { environmentId } = props.threadRef;
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const update = useAtomCommand(serverEnvironment.updateSettings, "save decision");
  if (!settings)
    return (
      <p className="text-sm">
        <T>Waiting for environment settings…</T>
      </p>
    );
  return (
    <DecisionList
      {...props}
      decisions={settings.savedDecisions}
      editable={canWrite && canOperate}
      save={async (changeDecision) => {
        const result = await update({
          environmentId,
          input: { patch: { changeDecision }, sparseResult: false },
        });
        if (result._tag !== "Success") return false;
        const rows = result.value.savedDecisions?.[decisionScopeKey(changeDecision.scope)] ?? [];
        const next = changeDecision.next;
        return next === null
          ? !rows.some((row) => row.id === changeDecision.previous?.id)
          : rows.some(
              (row) =>
                row.id === next.id && row.text === next.text && row.expiresAt === next.expiresAt,
            );
      }}
    />
  );
}

interface Editor {
  readonly scope: DecisionScope;
  readonly previous: SavedDecision | null;
  readonly text: string;
  readonly until: string;
  readonly revoke: boolean;
}

function localTime(value: number | null): string {
  if (value === null) return "";
  const date = new Date(value);
  return new Date(value - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function DecisionList({
  decisions,
  threadRef,
  projectId,
  editable,
  latestMessage,
  save,
}: Props & {
  readonly decisions: SavedDecisions;
  readonly editable: boolean;
  readonly save: (change: DecisionChange) => Promise<boolean>;
}) {
  const gt = useGT();
  const minute = useNowMinute();
  const now = Date.parse(`${minute}:00Z`);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const labels = { environment: gt`Environment`, project: gt`Project`, thread: gt`Thread` };
  const items = applicableDecisions(decisions, projectId, threadRef.threadId, now);
  const start = (scope: DecisionScope, previous: SavedDecision | null, revoke = false) => {
    setFailed(false);
    setEditor({
      scope,
      previous,
      revoke,
      text: previous?.text ?? "",
      until: localTime(previous?.expiresAt ?? null),
    });
  };
  const submit = async () => {
    if (!editable || !editor || busy) return;
    const expiresAt = editor.until === "" ? null : Date.parse(editor.until);
    if (
      !editor.revoke &&
      (!editor.text.trim() ||
        (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())))
    )
      return;
    setBusy(true);
    try {
      const ok = await save({
        scope: editor.scope,
        previous: editor.previous,
        next: editor.revoke
          ? null
          : {
              id: editor.previous?.id ?? randomUUID(),
              text: editor.text.trim(),
              expiresAt,
            },
      });
      setFailed(!ok);
      if (ok) setEditor(null);
    } finally {
      setBusy(false);
    }
  };
  const expired = editor?.until && Date.parse(editor.until) <= now;
  return (
    <section className="space-y-4 text-sm" aria-label={gt`Decisions`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">
          <T>Decisions</T>
        </h2>
        {editable && !editor && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => start({ kind: "thread", projectId, threadId: threadRef.threadId }, null)}
          >
            <PlusIcon />
            <T>Add decision</T>
          </Button>
        )}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Active decisions follow the next message across provider changes. They never grant
          permissions.
        </T>
      </p>
      {editable && editor && (
        <form
          className="space-y-3 rounded-xl border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {editor.revoke ? (
            <>
              <h3 className="font-medium">
                <T>Revoke this decision?</T>
              </h3>
              <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
                {editor.text}
              </p>
              <p className="text-xs text-muted-foreground">
                <T>
                  This stops future use. Earlier messages and running agents keep their context.
                </T>
              </p>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-1">
                {decisionScopes(projectId, threadRef.threadId)
                  .toReversed()
                  .map((scope) => (
                    <Button
                      key={scope.kind}
                      type="button"
                      size="compact"
                      variant={scope.kind === editor.scope.kind ? "default" : "outline"}
                      aria-pressed={scope.kind === editor.scope.kind}
                      disabled={busy || editor.previous !== null}
                      onClick={() => setEditor({ ...editor, scope })}
                    >
                      {labels[scope.kind]}
                    </Button>
                  ))}
              </div>
              <Textarea
                aria-label={gt`Decision`}
                rows={4}
                dir="auto"
                required
                disabled={busy}
                value={editor.text}
                placeholder={gt`What should agents remember?`}
                onChange={(event) => setEditor({ ...editor, text: event.target.value })}
              />
              {!editor.previous && latestMessage.trim() && !editor.text && (
                <Button
                  size="compact"
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setEditor({ ...editor, text: latestMessage })}
                >
                  <T>Use my last message</T>
                </Button>
              )}
              <label className="grid gap-1 text-xs">
                <T>Expires in local time (optional)</T>
                <Input
                  type="datetime-local"
                  value={editor.until}
                  disabled={busy}
                  onChange={(event) => setEditor({ ...editor, until: event.target.value })}
                />
              </label>
              {expired && (
                <p role="alert" className="text-xs text-destructive-foreground">
                  <T>Choose a future time or clear the expiry.</T>
                </p>
              )}
              <p className="text-xs leading-relaxed text-muted-foreground">
                <T>
                  Saved in shared environment settings. Scope controls which agents receive it.
                  Leave out secrets.
                </T>
              </p>
            </>
          )}
          {failed && (
            <p role="alert" className="text-xs text-destructive-foreground">
              <T>Could not confirm the change. Check the connection and reopen the decision.</T>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setEditor(null)}
            >
              <T>Cancel</T>
            </Button>
            <Button
              type="submit"
              size="sm"
              variant={editor.revoke ? "destructive" : "default"}
              disabled={busy || (!editor.revoke && (!editor.text.trim() || Boolean(expired)))}
            >
              {editor.revoke ? gt`Revoke` : gt`Save decision`}
            </Button>
          </div>
        </form>
      )}
      {!items.length && !editor && (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
          <T>No decisions apply to this thread yet.</T>
        </p>
      )}
      <ul className="divide-y">
        {items.map(({ decision, scope, expired }) => (
          <li className="space-y-1.5 py-3" key={JSON.stringify([scope.kind, decision.id])}>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium">{labels[scope.kind]}</span>
              {expired && (
                <span>
                  <T>Expired</T>
                </span>
              )}
              <span className="flex-1" />
              {editable && !editor && (
                <>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={gt`Edit decision`}
                    onClick={() => start(scope, decision)}
                  >
                    <PencilIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={gt`Revoke decision`}
                    onClick={() => start(scope, decision, true)}
                  >
                    <Trash2Icon />
                  </Button>
                </>
              )}
            </div>
            <p dir="auto" className="wrap-anywhere whitespace-pre-wrap leading-relaxed">
              {decision.text}
            </p>
            {decision.expiresAt !== null && (
              <p className="text-xs text-muted-foreground">
                <T>
                  Until <Var>{new Date(decision.expiresAt).toLocaleString()}</Var>
                </T>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
