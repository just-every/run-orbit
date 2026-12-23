import {contactEmailKey} from '../records/identity';
import {activeSuppressionTokens,privacyMatcher} from '../records/suppression';
import {customerSignalSql} from '../signals/test-events';
import {shownState} from '../outreach/approved-wait';
import {RecordError} from '../records/shared';
import {planScope,type ActualSend,type PlannedPerson,type PlannedSend,type SwitchOnPlan} from './model';
import {readOldTool} from './old-tool';
import {parsed,SwitchOnRepository} from './repository';

const mostPlanned = 1000;

interface PlannedRow {kind:PlannedSend['kind'];id:string;email:string;name:string|null;step:string|null;send_at:string|null;subject:string;body:string;reason:string|null;by:string|null;draft_id:string|null;stale:string|null;saved_at:string}
interface ContactRow {id:string;name:string|null;email_key:string|null;contactability:string;company:string|null}
interface SentRow {id:string;contact_id:string|null;email:string|null;at:string|null;day_only:number;subject:string|null;body:string|null;step:string|null;campaign:string|null;status:string|null;log:string|null;fingerprint:string|null}

/** Saved proposals beside the drafts and scheduled messages Orbit already holds. A draft counts while it could still be sent. */
const stores = [['drafts','outbound_messages'],['record_mail_drafts','record_mail_outbound_messages']] as const;
const plannedSql = `SELECT 'proposal' AS kind,id,email_key AS email,name,step,send_at,subject,body,reason,proposed_by AS "by",NULL AS draft_id,NULL AS stale,proposed_at AS saved_at FROM send_proposals`
  + stores.map(([drafts,messages])=>`
  UNION ALL SELECT 'draft',d.id,lower(trim(d.recipient_email)),c.name,NULL,NULL,d.subject,d.body,NULL,NULL,d.id,CASE WHEN d.is_stale=1 THEN COALESCE(d.stale_reason,'Customer context changed') END,d.updated_at
    FROM ${drafts} d LEFT JOIN contacts c ON c.id=d.recipient_contact_id LEFT JOIN opportunities o ON o.id=d.opportunity_id
    WHERE COALESCE(o.lifecycle,'open')='open' AND NOT EXISTS(SELECT 1 FROM ${messages} m WHERE m.draft_id=d.id AND m.revision=d.revision AND ${shownState('m')} NOT IN('draft','cancelled'))
      AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND json_extract(h.payload_json,'$.draftId')=d.id)
  UNION ALL SELECT 'scheduled',m.id,lower(trim(m.recipient_email)),c.name,NULL,COALESCE(m.next_attempt_at,m.scheduled_at),m.subject,m.body,NULL,NULL,m.draft_id,NULL,m.created_at
    FROM ${messages} m LEFT JOIN contacts c ON c.id=m.contact_id WHERE ${shownState('m')}='scheduled'`).join('');

const keyOf = (email:string) => { try { return contactEmailKey(email); } catch { return null; } };

/** What would be sent, person by person, beside what already was. Read only. */
export async function readSwitchOnPlan(db:D1Database, raw:unknown, senderReady:boolean, now = new Date()):Promise<SwitchOnPlan> {
  const {emails,period} = parsed(planScope,raw), logs = await new SwitchOnRepository(db).logs(), asOf = now.toISOString();
  if (period && period.to>asOf) throw new RecordError(400,`The period must already have ended. It is now ${asOf}.`);
  const all = async <T>(sql:string, ...values:unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results;
  // In a period, everyone the logs or the plan reach. A loaded send stays with the contact who has since changed address.
  const inPeriod = period && (await all<{email:string}>(`SELECT COALESCE(c.email_key,s.email_key) AS email FROM outside_sends s LEFT JOIN contacts c ON c.id=s.contact_id WHERE s.sent_at>=?1 AND s.sent_at<?2
    UNION SELECT email FROM (${plannedSql}) WHERE send_at>=?1 AND send_at<?2 AND email IS NOT NULL`,period.from,period.to)).map(row=>row.email);
  const asked = emails?.map(email=>contactEmailKey(email)!) ?? inPeriod ?? null, only = asked ? JSON.stringify(asked) : null;
  const filter = 'WHERE (?1 IS NULL OR email IN(SELECT value FROM json_each(?1)))';
  const [planned,total,notes] = await Promise.all([
    all<PlannedRow>(`SELECT * FROM (${plannedSql}) ${filter} ORDER BY email NOT IN(SELECT email_key FROM outside_sends),send_at IS NULL,send_at,email LIMIT ${mostPlanned}`,only),
    db.prepare(`SELECT count(*) AS n FROM (${plannedSql}) ${filter}`).bind(only).first<number>('n'),
    db.prepare('SELECT summary,needs_json,noted_by,noted_at FROM send_proposal_notes').first<{summary:string|null;needs_json:string;noted_by:string|null;noted_at:string}>(),
  ]);

  // One person can hold several addresses. A send to any of them is a send to the person.
  const wanted = JSON.stringify([...new Set([...(asked??[]),...planned.map(row=>row.email)])]);
  const contacts = await all<ContactRow>(`SELECT c.id,c.name,c.email_key,c.contactability,co.name AS company FROM contacts c LEFT JOIN companies co ON co.id=c.company_id
    WHERE c.id IN(SELECT id FROM contacts WHERE email_key IN(SELECT value FROM json_each(?1))
      UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key IN(SELECT value FROM json_each(?1)))`,wanted);
  const ids = JSON.stringify(contacts.map(contact=>contact.id));
  const aliases = await all<{contact:string;email:string}>("SELECT survivor_id AS contact,identity_key AS email FROM record_aliases WHERE record_type='contact' AND survivor_id IN(SELECT value FROM json_each(?))",ids);
  const customers = new Map((await all<{contact:string;since:string}>(`SELECT contact,min(closed_at) AS since FROM (
      SELECT oc.contact_id AS contact,o.closed_at FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id AND o.lifecycle='won' WHERE oc.contact_id IN(SELECT value FROM json_each(?1))
      UNION ALL SELECT c.id,o.closed_at FROM contacts c JOIN opportunities o ON o.company_id=c.company_id AND o.lifecycle='won' WHERE c.id IN(SELECT value FROM json_each(?1))
    ) WHERE closed_at IS NOT NULL GROUP BY contact`,ids)).map(row=>[row.contact,row.since]));
  const contactOf = new Map<string,ContactRow>(), byId = new Map(contacts.map(contact=>[contact.id,contact]));
  for (const contact of contacts) if (contact.email_key) contactOf.set(contact.email_key,contact);
  for (const alias of aliases) if (!contactOf.has(alias.email)) contactOf.set(alias.email,byId.get(alias.contact)!);

  const people = new Map<string,PlannedPerson>();
  const person = (email:string, contactId?:string|null, name?:string|null) => {
    const contact = contactId ? byId.get(contactId) : contactOf.get(email), key = contact?.id ?? email;
    let entry = people.get(key);
    if (!entry) {
      entry = {key,email:contact?.email_key ?? email,name:contact?.name ?? name ?? null,company:contact?.company ?? null,contactId:contact?.id ?? null,
        standing:'unknown',blocked:contact?.contactability==='do_not_contact' ? 'Marked do not contact' : null,
        blockedSince:null,customerSince:customers.get(contact?.id ?? '') ?? null,planned:[],actual:[],replies:[]};
      people.set(key,entry);
    }
    entry.name ??= name ?? null;
    return entry;
  };
  const starts = logs.flatMap(log=>log.coveredFrom ?? []).sort(), ends = logs.flatMap(log=>log.coveredTo ?? []).sort();
  const coverage = logs.length ? {from:starts[0] ?? null,to:ends.at(-1) ?? null} : null;
  for (const email of asked ?? []) person(email);
  for (const row of planned) person(keyOf(row.email) ?? row.email,null,row.name).planned.push({
    kind:row.kind,id:row.id,step:row.step ?? '',sendAt:row.send_at,subject:row.subject,body:row.body,reason:row.reason,by:row.by,draftId:row.draft_id,needsReview:row.stale,savedAt:row.saved_at,
    afterLog:Boolean(coverage && (!coverage.to || (row.send_at && row.send_at<asOf ? row.send_at : asOf)>coverage.to)),
  });

  const keys = JSON.stringify([...new Set([...JSON.parse(wanted) as string[],...contacts.flatMap(contact=>contact.email_key ?? []),...aliases.map(alias=>alias.email)])]);
  const plain = "0 AS day_only,NULL AS step,NULL AS campaign,NULL AS log,NULL AS fingerprint";
  const linked = "JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact' WHERE l.record_id IN(SELECT value FROM json_each(?))";
  const imported = "FROM timeline_entries t JOIN timeline_entry_records l ON l.timeline_entry_id=t.id AND l.record_type='contact' WHERE t.kind='import.email' AND l.record_id IN(SELECT value FROM json_each(?))";
  const [logged,orbit,mailbox,oldCrm,byHand,replies] = await Promise.all([
    all<SentRow>(`SELECT s.id,s.contact_id,s.email_key AS email,s.sent_at AS at,s.day_only,s.subject,s.body,s.step,s.campaign,s.status,l.name AS log,s.fingerprint
      FROM outside_sends s JOIN outside_send_logs l ON l.id=s.log_id WHERE s.email_key IN(SELECT value FROM json_each(?1)) OR s.contact_id IN(SELECT value FROM json_each(?2)) ORDER BY l.loaded_at,s.id`,keys,ids),
    all<SentRow>(stores.map(([,messages])=>`SELECT m.id,m.contact_id,lower(trim(m.recipient_email)) AS email,COALESCE(m.first_attempt_at,m.approved_at) AS at,m.subject,m.body,m.state AS status,${plain}
      FROM ${messages} m WHERE m.state IN('queued','reconciling','accepted','delivered','bounced','delivery-unknown')
        AND (m.contact_id IN(SELECT value FROM json_each(?1)) OR lower(trim(m.recipient_email)) IN(SELECT value FROM json_each(?2)))`).join(' UNION ALL '),ids,keys),
    all<SentRow>(`SELECT s.id,l.record_id AS contact_id,NULL AS email,s.occurred_at AS at,s.subject,NULL AS body,NULL AS status,${plain} FROM signals s ${linked} AND s.type='email.sent' AND ${customerSignalSql()}`,ids),
    all<SentRow>(`SELECT t.id,l.record_id AS contact_id,NULL AS email,t.occurred_at AS at,json_extract(t.payload_json,'$.subject') AS subject,json_extract(t.payload_json,'$.text') AS body,NULL AS status,${plain}
      ${imported} AND json_extract(t.payload_json,'$.direction') IS NOT 'received'`,ids),
    all<SentRow>(`SELECT t.id,NULL AS contact_id,lower(trim(json_extract(t.payload_json,'$.recipient'))) AS email,t.occurred_at AS at,json_extract(t.payload_json,'$.subject') AS subject,json_extract(t.payload_json,'$.body') AS body,NULL AS status,${plain}
      FROM timeline_entries t WHERE t.kind='draft.sent-by-hand' AND lower(trim(json_extract(t.payload_json,'$.recipient'))) IN(SELECT value FROM json_each(?))`,keys),
    all<{contact_id:string;at:string}>(`SELECT l.record_id AS contact_id,s.received_at AS at FROM signals s ${linked} AND s.type='email.replied' AND ${customerSignalSql()}
      UNION ALL SELECT l.record_id,t.occurred_at ${imported} AND json_extract(t.payload_json,'$.direction')='received' ORDER BY 2`,ids,ids),
  ]);
  // The files come oldest first. What a later export says became of a send replaces what an earlier one said.
  const latest = new Map(logged.flatMap(row=>row.fingerprint && row.status ? [[row.fingerprint,row.status] as const] : []));
  for (const row of logged) row.status = latest.get(row.fingerprint ?? '') ?? row.status;
  const seen = new Set<string>(), reached = new Set(JSON.parse(keys) as string[]);
  // A send can belong to whoever holds the address now and to the contact who held it when it went.
  const holders = (row:SentRow) => [...new Set([...(row.contact_id && byId.has(row.contact_id) ? [person('',row.contact_id)] : []),...(!row.contact_id || reached.has(row.email ?? '') ? [person(row.email ?? '')] : [])])];
  for (const [source,rows] of [['log',logged],['mailbox',mailbox],['old_crm',oldCrm],['by_hand',byHand],['orbit',orbit]] as const) for (const row of rows) {
    if (row.fingerprint) { if (seen.has(row.fingerprint)) continue; seen.add(row.fingerprint); }
    for (const entry of source==='log' ? holders(row) : [person(row.email ?? '',row.contact_id)]) {
    const at = row.at ? new Date(row.at).toISOString() : null;
    // A script that sends through a connected mailbox, or that the old CRM recorded, appears in both the log and there. Show it once.
    if ((source==='mailbox' || source==='old_crm') && entry.actual.some(send=>send.source==='log' && send.subject===row.subject && send.at && at && Math.abs(Date.parse(send.at)-Date.parse(at))<600_000)) continue;
    // Two exports of the same send can carry different columns. Same person, same moment: keep the fuller one.
    const twin = source==='log' && at && !row.day_only ? entry.actual.findIndex(send=>send.source==='log' && send.at===at && !send.dayOnly && (!send.subject || !row.subject || send.subject===row.subject)) : -1;
    if (twin>=0) { const kept = entry.actual[twin]!; for (const field of ['subject','body','step','campaign','status'] as const) kept[field] ??= row[field]; continue; }
    entry.actual.push({source,id:row.id,at,dayOnly:Boolean(row.day_only),subject:row.subject,body:row.body,step:row.step,campaign:row.campaign,status:row.status,log:row.log} satisfies ActualSend);
    }
  }
  for (const reply of replies) people.get(reply.contact_id)?.replies.push(new Date(reply.at).toISOString());

  const stopped = await activeSuppressionTokens(db,true), match = stopped.size ? await privacyMatcher(db,[]) : null;
  const result = [...people.values()];
  for (const entry of result) {
    entry.actual.sort((a,b)=>(a.at ?? '').localeCompare(b.at ?? ''));
    entry.standing = entry.actual.some(send=>send.source!=='orbit') ? 'contacted' : logs.length ? 'not_in_log' : 'unknown';
    const since = match ? (await match(entry.email)).flatMap(token=>stopped.get(token) ?? []).sort()[0] : undefined;
    if (since) { entry.blocked ??= 'Opted out, bounced or erased'; entry.blockedSince = new Date(since).toISOString(); }
    const ownSends = entry.actual.some(send=>send.source==='orbit');
    for (const send of entry.planned) send.step ||= ownSends || entry.standing==='contacted' ? 'Follow-up' : 'First email';
  }
  const rank = {contacted:0,unknown:1,not_in_log:2};
  result.sort((a,b)=>rank[a.standing]-rank[b.standing] || (a.planned[0]?.sendAt ?? '9').localeCompare(b.planned[0]?.sendAt ?? '9') || a.email.localeCompare(b.email));
  const standing = (value:PlannedPerson['standing']) => result.filter(entry=>entry.standing===value).length;
  const logOnly = await db.prepare(`SELECT count(DISTINCT email_key) AS n FROM outside_sends WHERE email_key NOT IN(SELECT value FROM json_each(?1))
    AND (contact_id IS NULL OR contact_id NOT IN(SELECT value FROM json_each(?2))) AND email_key NOT IN(SELECT email FROM (${plannedSql}) WHERE email IS NOT NULL)`).bind(keys,ids).first<number>('n');
  return {
    asOf,senderReady,logs,people:result,coverage,oldTool:await readOldTool(db,now),
    counts:{people:result.length,sends:total ?? 0,shown:planned.length,contacted:standing('contacted'),unknown:standing('unknown'),notInLog:standing('not_in_log'),
      blocked:result.filter(entry=>entry.blocked).length,logOnly:logOnly ?? 0},
    notes:notes ? {summary:notes.summary,needs:JSON.parse(notes.needs_json) as string[],by:notes.noted_by,at:notes.noted_at} : null,
  };
}
