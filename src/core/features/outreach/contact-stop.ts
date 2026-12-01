import {recordMailDatabase} from './record-mail-storage';

/** Stops follow-ups in both composers without requiring a signal link (OUT-007). */
export function stopScheduledOutreach(db:D1Database,contactIds:string[],reason:string,at:string):D1PreparedStatement[]{
 if(!contactIds.length)return [];
 const ids=JSON.stringify(contactIds);
 return [db,recordMailDatabase(db)].flatMap(mail=>[
  mail.prepare(`UPDATE drafts SET is_stale=1,stale_reason=?,updated_at=?
   WHERE recipient_contact_id IN(SELECT value FROM json_each(?))
   AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.draft_id=drafts.id AND m.revision=drafts.revision
    AND m.state IN('accepted','delivered','bounced','delivery-unknown','reconciling'))`).bind(reason,at,ids),
  mail.prepare("UPDATE outbound_messages SET state='cancelled',failure=?,updated_at=? WHERE state='scheduled' AND contact_id IN(SELECT value FROM json_each(?))").bind(reason,at,ids),
 ]);
}
