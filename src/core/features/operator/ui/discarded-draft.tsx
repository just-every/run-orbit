import { Link } from "@tanstack/react-router";
import type { DiscardedDraft } from "../../drafts/discard";
import { formatDateTime } from "./formatters";
import { OperatorShell, OperatorState } from "./operator-shell";

/** What a link to a discarded draft shows: when it was refused, by whom and why. */
export function DiscardedDraftPage({ discarded }: { discarded: DiscardedDraft }) {
  const { at, by, reason, subject, opportunityId } = discarded;
  return <OperatorShell title="Draft discarded" action={opportunityId
    ? <Link className="operator-back-link" to="/app/opportunities/$id" params={{ id: opportunityId }}>← Opportunity detail</Link>
    : <Link className="operator-back-link" to="/app">← Back to NOW</Link>}>
    <OperatorState>
      {subject ? `“${subject}” was discarded` : "This draft was discarded"}{by ? ` by ${by}` : ""} on <time dateTime={at}>{formatDateTime(at)}</time>. Orbit did not send it.
      <br />{reason ? `Reason: ${reason}` : "No reason was given."}
    </OperatorState>
  </OperatorShell>;
}
