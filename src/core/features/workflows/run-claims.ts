import type { Fence } from '../identity/store';
import type { Run } from './contracts';

// Give a run time to finish even when successive timer invocations overlap.
const interruptionWindowMs = 30 * 60 * 1000;
export const workflowDeadLetterAttempts = 3;

export const workflowResumeStates = ['failed', 'dead_letter', 'needs_approval'];

export const uncertainWebhook = (runId: string) =>
  `EXISTS(SELECT 1 FROM workflow_steps WHERE run_id=${runId} AND status='submitting')`;

export function workflowClaim(run: Pick<Run, 'id' | 'attempts'>): Fence {
  return { sql: "EXISTS(SELECT 1 FROM workflow_runs WHERE id=? AND attempts=? AND status='running')", args: [run.id, run.attempts] };
}

export async function recoverInterruptedRuns(db: D1Database, at: string) {
  await db.prepare(`UPDATE workflow_runs
    SET status=CASE WHEN attempts>=${workflowDeadLetterAttempts} THEN 'dead_letter' ELSE 'failed' END,
        reason=CASE WHEN ${uncertainWebhook('workflow_runs.id')}
          THEN 'Workflow interrupted during a webhook. Check the receiving system before taking further action. Orbit will not send the webhook again.'
          ELSE 'Workflow interrupted. Review its recorded actions before resuming.' END,
        updated_at=?
    WHERE status='running' AND updated_at<=?`)
    .bind(at, new Date(Date.parse(at) - interruptionWindowMs).toISOString()).run();
}
