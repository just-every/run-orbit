import {dispatchObligationReminders} from '../obligations/effects';
import {recordMailDatabase} from './record-mail-storage';
import {archiveImportActive} from '../../platform/archive-maintenance';
import { createId } from '../../shared/ids';
import { decayedContributionSql, processEvaluationJobs, refreshAgedEvaluation } from '../workbench/evaluation-repository';
import { OutreachService } from './service';
import type { OutboundMail } from '../../platform/outbound-mail';

const decayScanLimit = 1000;

async function refreshAgedScores(db: D1Database, at: string, limit: number) {
 const cursor = await db.prepare("SELECT value FROM runtime_controls WHERE name='evaluation_decay_cursor'").first<string>('value') ?? '';
 // Page through the current evaluation index. An unchanged score breakdown requires no new evaluation.
 const {results} = await db.prepare(`WITH candidates AS MATERIALIZED (
   SELECT opportunity_id,id,evaluated_at FROM evaluations
   WHERE status='current' AND opportunity_id>? ORDER BY opportunity_id LIMIT ?
 )
 SELECT e.opportunity_id,e.id,CASE WHEN e.evaluated_at<? AND o.lifecycle='open' THEN EXISTS(
   SELECT 1 FROM evaluation_contributions c JOIN signals s ON s.id=c.signal_id
   WHERE c.evaluation_id=e.id AND c.contribution<>${decayedContributionSql}
 ) ELSE 0 END AS changed
 FROM candidates e JOIN opportunities o ON o.id=e.opportunity_id ORDER BY e.opportunity_id`)
   .bind(cursor,decayScanLimit,at,at).all<{opportunity_id:string;id:string;changed:number}>();
 let scanned = 0, refreshed = 0;
 try {
  for (const candidate of results) {
   if (refreshed >= limit) break;
   scanned++;
   if (!candidate.changed) continue;
   await refreshAgedEvaluation(db,candidate.opportunity_id,candidate.id,at);
   refreshed++;
  }
 } finally {
  // Resume after the last checked deal. A failed deal is retried on the next sweep.
  const finished = scanned === results.length && results.length < decayScanLimit;
  const next = finished ? '' : (results[scanned - 1]?.opportunity_id ?? cursor);
  if (next !== cursor) await db.prepare(`INSERT INTO runtime_controls(name,value) VALUES('evaluation_decay_cursor',?)
    ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE runtime_controls.value=?`).bind(next,cursor).run();
 }
}

export async function runOrbitTimers(db:D1Database,mail?:OutboundMail,now=new Date(),limits={mail:50,evaluations:100,transitions:-1,scoreRefreshes:25}){
 if(await archiveImportActive(db))return;
 await processEvaluationJobs(db,limits.evaluations);
 await dispatchObligationReminders(db,now.toISOString());
 const at=now.toISOString();
 const run=createId(),prefix=`${run}:`;
 // Select and publish every due transition in one transaction. The timeline is
 // the durable selected set, so inserting it cannot invalidate the stale test
 // before the corresponding opportunity update runs.
 await db.batch([
  db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
   SELECT ?||o.id,'queue.now',?,?,'feature',NULL,'timer',json_object('opportunityId',o.id,'reason',CASE WHEN o.expected_close_at<=? THEN 'Expected close date passed' WHEN o.next_due_at<=? THEN 'Awaiting-response interval elapsed' ELSE 'Opportunity became stale' END)
   FROM opportunities o CROSS JOIN workspace_settings w LEFT JOIN pipeline_stage_rules r ON r.stage_id=o.stage_id WHERE o.lifecycle='open' AND o.queue_state<>'now'
   AND (o.expected_close_at<=? OR (o.queue_state='next' AND o.next_due_at<=? AND NOT EXISTS(SELECT 1 FROM (SELECT opportunity_id,state FROM outbound_messages UNION ALL SELECT opportunity_id,state FROM record_mail_outbound_messages) m WHERE m.opportunity_id=o.id AND m.state='scheduled'))
   OR (o.queue_state<>'next' AND julianday(COALESCE((SELECT MAX(t.occurred_at) FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE r.record_type='opportunity' AND r.record_id=o.id),o.created_at))<julianday(?)-COALESCE(r.stale_interval_days,w.stale_interval_days))) ORDER BY o.updated_at LIMIT ?`)
   .bind(prefix,at,at,at,at,at,at,at,limits.transitions),
  db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) SELECT id,'opportunity',json_extract(payload_json,'$.opportunityId') FROM timeline_entries WHERE id>=? AND id<?")
   .bind(prefix,`${run};`),
  db.prepare("UPDATE opportunities SET queue_state='now',queue_reason=(SELECT json_extract(t.payload_json,'$.reason') FROM timeline_entries t WHERE t.id=?||opportunities.id),next_due_at=NULL,updated_at=? WHERE lifecycle='open' AND queue_state<>'now' AND EXISTS(SELECT 1 FROM timeline_entries t WHERE t.id=?||opportunities.id)")
   .bind(prefix,at,prefix)
 ]);
 if(mail){const service=new OutreachService(db,mail);await service.dispatchDue(now,limits.mail);await service.reconcile(now,limits.mail);const recordService=new OutreachService(recordMailDatabase(db),mail);await recordService.dispatchDue(now,limits.mail);await recordService.reconcile(now,limits.mail);}
 if(limits.scoreRefreshes>0)await refreshAgedScores(db,at,limits.scoreRefreshes);
}
