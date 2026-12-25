import {nativeMailDatabase} from '../outreach/record-mail-storage';
import {customerSignalSql} from '../signals/test-events';
import {loggedSince} from './logged-contact';
import {sendTimes} from './send-times';

/** An old tool that keeps sending beside Orbit. `loadedTo` is how far the loaded logs reach and `neededTo` how far
 * they must reach before the company starts an email: the start of today, or the end of its last day. `stoppedFrom` is
 * the end of its last day. `firstEmailsHeld` says in words that the owner lets no first email go before then. */
export interface OldTool {sendsUntil:string;stoppedFrom:string;loadedTo:string|null;neededTo:string;outOfDate:boolean;firstEmailsHeld:string|null}

const dayMs = 86_400_000;
/** The first moment of a day on a clock. */
function dayStart(day:string, zone:string) {
  const time = sendTimes([],zone).read(day);
  if ('problem' in time) throw new Error(time.problem);
  return time.at;
}
const dayAfter = (day:string) => new Date(Date.parse(day)+dayMs).toISOString().slice(0,10);
export const dayOn = (now:Date, zone:string) => new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);

/** The owner's choice sits beside the last day, in every log that names one, and ends with the latest of those days. */
export const heldUntilSql = `(SELECT max(json_extract(chosen.reading_json,'$.sendsUntil')) FROM outside_send_logs chosen WHERE json_extract(chosen.reading_json,'$.firstEmailsWait')=1)`;
const heldWords = 'The owner decided that Orbit sends no first email to anybody until the old tool has stopped.';

/** What the newest log that names a last day says. Null when no loaded log names one. How far its tool is loaded is read
 * from the logs that name a last day too or have the same columns, for one without rows the same recipient column: another
 * tool's log says nothing of it. */
export async function readOldTool(db:D1Database, now:Date):Promise<OldTool|null> {
  const row = await db.prepare(`SELECT json_extract(old.reading_json,'$.sendsUntil') AS sends_until,${heldUntilSql} AS held_until,
      coalesce((SELECT timezone FROM workspace_settings WHERE id='workspace'),'UTC') AS zone,
      (SELECT max(log.covered_to) FROM outside_send_logs log WHERE json_extract(log.reading_json,'$.sendsUntil') IS NOT NULL
        OR (json_extract(log.reading_json,'$.rows')=0 AND json_extract(log.reading_json,'$.columns.recipient')=json_extract(old.reading_json,'$.columns.recipient')) OR json_extract(log.reading_json,'$.columns')=json_extract(old.reading_json,'$.columns')) AS loaded_to
    FROM outside_send_logs old WHERE json_extract(old.reading_json,'$.sendsUntil') IS NOT NULL ORDER BY old.loaded_at DESC,old.id DESC LIMIT 1`)
    .first<{sends_until:string;held_until:string|null;zone:string;loaded_to:string|null}>();
  if (!row) return null;
  const today = dayOn(now,row.zone), stoppedFrom = dayStart(dayAfter(row.sends_until),row.zone), neededTo = [dayStart(today,row.zone),stoppedFrom].sort()[0]!;
  return {sendsUntil:row.sends_until,stoppedFrom,loadedTo:row.loaded_to,neededTo,outOfDate:!row.loaded_to || row.loaded_to<neededTo,
    firstEmailsHeld:row.held_until && today<=row.held_until && now.toISOString()<stoppedFrom
      ? `${heldWords} Its last day is ${row.sends_until}, so first emails are held until that day has passed. Answers to people who wrote to the company, and follow-ups in a conversation Orbit already has, are not held.` : null};
}

const stores = ['outbound_messages','record_mail_outbound_messages'];

const recipientOf = (db:D1Database, draft:string) => db.prepare('SELECT recipient_contact_id FROM drafts WHERE id=?').bind(draft).first<string>('recipient_contact_id');

/** Whether Orbit already has a conversation with a contact. An email that only a connected mailbox saw leaving starts none:
 * the old tool may have sent it from there. */
const hasConversation = (root:D1Database, contact:string|null) => root.prepare(`SELECT 1 FROM contacts c WHERE c.id=? AND (
      EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id WHERE l.record_type='contact' AND l.record_id=c.id AND s.type IN('email.replied','form.submitted','chat.started','meeting.booked','meeting.rescheduled','meeting.completed') AND ${customerSignalSql()})
      OR EXISTS(SELECT 1 FROM marketing_form_submissions m WHERE m.contact_id=c.id)
      OR EXISTS(SELECT 1 FROM unlinked_replies u WHERE lower(trim(u.sender))=lower(trim(c.email)))
      OR EXISTS(SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id AND t.kind='import.email'
        AND json_extract(t.payload_json,'$.direction')='received' WHERE r.record_type='contact' AND r.record_id=c.id)
      OR EXISTS(SELECT 1 FROM timeline_entries t WHERE t.kind='draft.sent-by-hand' AND lower(trim(json_extract(t.payload_json,'$.recipient')))=lower(trim(c.email)))
      OR EXISTS(SELECT 1 FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id AND o.lifecycle='won' WHERE oc.contact_id=c.id)
      OR EXISTS(SELECT 1 FROM (${stores.map(table=>`SELECT contact_id,recipient_email,state FROM ${table}`).join(' UNION ALL ')}) mail
        WHERE mail.state IN('accepted','delivered','reconciling','delivery-unknown') AND (mail.contact_id=c.id OR lower(trim(mail.recipient_email))=lower(trim(c.email)))))`).bind(contact).first();

/** What holds a person's own or a scheduled email: the choice above, when Orbit has no conversation with the recipient yet. */
export async function firstEmailHold(db:D1Database, draft:string, now:Date) {
  const root = nativeMailDatabase(db), tool = await readOldTool(root,now);
  if (!tool?.firstEmailsHeld) return null;
  return await hasConversation(root,await recipientOf(db,draft)) ? null : {until:tool.stoppedFrom,words:tool.firstEmailsHeld};
}

/** What a scheduled first email still waits for once nothing holds it. The old tool may have written to the same person after the
 * approval: a loaded log that says so sends the email back to its author, and one that was held goes only when the log is complete. */
export async function firstEmailOvertaken(db:D1Database, message:{draft_id:string;approved_at:string;failure:string|null}, now:Date) {
  const root = nativeMailDatabase(db), contact = await recipientOf(db,message.draft_id);
  if (!contact || await hasConversation(root,contact)) return null;
  if (await loggedSince(root,contact,message.approved_at))
    return {review:true,words:'Not sent: your old tool wrote to this person after you approved this email. Review it, then retry.'};
  const tool = message.failure?.includes(heldWords) ? await readOldTool(root,now) : null;
  return tool?.outOfDate ? {review:false,words:`${heldWords} That day has passed, but its log is loaded only ${tool.loadedTo ? `up to ${tool.loadedTo}` : 'without a date'}, so it may have written to this person since. Load its last log under Settings, Mail, Before you switch on, and this email goes.`} : null;
}

/** Emails that wait for the old tool's last day are looked at again at once: the day or the choice has changed. They stay
 * marked as held, so that its last log still counts, unless the owner took the choice back. */
export const lookAgain = (db:D1Database, at:string, released=false) => stores.map(table=>db.prepare(`UPDATE ${table} SET next_attempt_at=?1${released ? ',failure=NULL' : ''}
  WHERE state IN('draft','scheduled') AND next_attempt_at>?1 AND instr(failure,?2)>0`).bind(at,heldWords));
