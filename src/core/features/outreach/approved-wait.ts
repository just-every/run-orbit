/** A person's yes to this exact email, kept while the email waits for the recipient's sending hours or for a sending
 * limit. The message stays a `draft`, which nothing else sends by itself. It holds ids and what the call said, no names. */
export interface ApprovedWait {
  tool:string;args:Record<string,unknown>;
  /** The email the person said yes to, and the earlier contact it told them about. */
  exact:string;logged:string|null;
  at:string;operation:string;approvers:string[];
  /** The lasting yes given with this email, which must still stand. */
  standing:string|null;
  person:string;agent:{id:string;name:string;specialist?:string|null};consent:string;scopes:string[];client:string|null;
}
export interface Later {retryAt:string;failure:string}

const marked = (mail:string,path:string) => `CASE WHEN json_valid(${mail}.render_snapshot_json) THEN json_type(${mail}.render_snapshot_json,'${path}') END`;
/** Approved, and leaves by itself at next_attempt_at. */
export const approvedWaits = (mail:string) => `(${mail}.state='draft' AND ${mail}.next_attempt_at IS NOT NULL AND COALESCE(${marked(mail,'$.approved')}='object',0))`;
/** Was approved and waited, and something ended that before it left. The draft can be asked about again. */
export const approvedEnded = (mail:string) => `(${mail}.state='draft' AND COALESCE(${marked(mail,'$.approvedEnded')}='true',0))`;
/** People read a waiting email as a scheduled one: it goes at that time, and they can cancel it. */
export const shownState = (mail:string) => `CASE WHEN ${approvedWaits(mail)} THEN 'scheduled' ELSE ${mail}.state END`;

export const shownTime = (mail:string) => `CASE WHEN ${approvedWaits(mail)} THEN ${mail}.next_attempt_at ELSE ${mail}.scheduled_at END`;

export const readWait = (message:{render_snapshot_json?:string|null}):ApprovedWait|null =>
  message.render_snapshot_json ? (JSON.parse(message.render_snapshot_json) as {approved?:ApprovedWait}).approved??null : null;

/** This draft revision was approved before: it still waits, or its wait ended unsent. */
export const approvedMessage = (db:D1Database,draftId:string,revision:number) => db.prepare(`SELECT id,next_attempt_at,${approvedWaits('outbound_messages')} AS waits
  FROM outbound_messages WHERE draft_id=? AND revision=? AND (${approvedWaits('outbound_messages')} OR ${approvedEnded('outbound_messages')})`)
  .bind(draftId,revision).first<{id:string;next_attempt_at:string;waits:number}>();

const deal = (db:D1Database,id:string,state:'next'|'now',reason:string,due:string|null,at:string) => db.prepare(`UPDATE opportunities SET queue_state=?,queue_reason=?,next_due_at=?,updated_at=?
  WHERE changes()>0 AND id=(SELECT opportunity_id FROM outbound_messages WHERE id=?) AND lifecycle='open'`).bind(state,reason,due,at,id);

/** The statements that keep one unsent message under its yes until then. */
export function waitStatements(db:D1Database,id:string,{retryAt,failure}:Later,approved:ApprovedWait) {
  const at = new Date().toISOString();
  return [db.prepare(`UPDATE outbound_messages SET state='draft',next_attempt_at=?,failure=?,updated_at=?,claimed_at=NULL,attempt_count=0,mailbox_submission_claimed=0,
      render_snapshot_json=json_remove(json_set(render_snapshot_json,'$.approved',json(?)),'$.approvedEnded')
      WHERE id=? AND state='draft' AND first_attempt_at IS NULL`).bind(retryAt,failure,at,JSON.stringify(approved),id),
    deal(db,id,'next','Approved email leaves by itself',retryAt,at)];
}

/** The yes no longer sends this email. Nothing was sent; the saved draft stays with the reason. */
export async function endWait(db:D1Database,id:string,reason:string) {
  const at = new Date().toISOString();
  const [ended] = await db.batch([
    db.prepare(`UPDATE outbound_messages SET state='draft',next_attempt_at=?,failure=?,updated_at=?,claimed_at=NULL,attempt_count=0,mailbox_submission_claimed=0,
      render_snapshot_json=json_set(json_remove(render_snapshot_json,'$.approved'),'$.approvedEnded',json('true'))
      WHERE id=? AND draft_id IS NOT NULL AND (${approvedWaits('outbound_messages')} OR state='cancelled' AND failure='Recipient permission changed before submission' AND first_attempt_at IS NULL)`).bind(at,`Approved, but not sent. ${reason}`,at,id),
    deal(db,id,'now','Approved email was not sent',null,at),
  ]);
  return ended!.meta.changes>0;
}
