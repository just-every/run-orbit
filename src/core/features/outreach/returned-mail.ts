import {audit} from '../records/shared';
import {messageMailDatabase, isRecordMailDatabase} from './record-mail-storage';

export interface ReturnedMessage {id:string;opportunity_id:string|null;contact_id:string|null;recipient_email:string;state:string;failure:string|null}
/** What the returned mail says: an enhanced status code and the receiving system's words. */
export interface ReturnReport {status:string;diagnostic:string;permanent:boolean}

const fields='id,opportunity_id,contact_id,recipient_email,state,failure';
const find=(where:string)=>`SELECT ${fields} FROM outbound_messages WHERE ${where} UNION ALL SELECT ${fields} FROM record_mail_outbound_messages WHERE ${where}`;

/** The Orbit send a returned mail quotes. Both mail stores hold sends; the returned mail must name the same recipient. */
export async function returnedMessage(db:D1Database,messageHeaderId:string,recipient:string){
 const rows=(await db.prepare(find('message_id=?1 AND lower(trim(recipient_email))=?2')).bind(messageHeaderId,recipient.trim().toLowerCase()).all<ReturnedMessage>()).results;
 return rows.length===1?rows[0]!:null;
}

export function sentMessage(db:D1Database,id:string){return db.prepare(find('id=?1')).bind(id).first<ReturnedMessage>();}

/** A temporary report also sets bounced. Only the first permanent report upgrades it.
 * Both doors commit the receipt and the recipient effects together. A repeat must
 * neither downgrade the diagnostic nor undo a later operator clear. */
export async function returnedStatements(db:D1Database,message:ReturnedMessage,report:ReturnReport,at:string,actor:string|null=null):Promise<D1PreparedStatement[]>{
 if(message.state==='bounced'){
  if(!report.permanent)return [];
  // Earlier agent receipts have status only. The diagnostic itself is free text
  // for provider events and cannot establish that a stop was applied.
  if(await db.prepare(`SELECT 1 FROM audit_entries WHERE action='message.returned' AND entity_type='message' AND entity_id=?
    AND COALESCE(json_extract(details_json,'$.permanent'),json_extract(details_json,'$.status') LIKE '5.%')`).bind(message.id).first())return [];
 }
 const mail=await messageMailDatabase(db,message.id);
 return [
  mail.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'returned_message',NULL WHERE NOT EXISTS(
    SELECT 1 FROM outbound_messages WHERE id=? AND state=? AND failure IS ? AND contact_id IS ? AND opportunity_id IS ? AND recipient_email=?
    AND state IN('accepted','delivered','bounced'))`).bind(message.id,message.state,message.failure,message.contact_id,message.opportunity_id,message.recipient_email),
  mail.prepare("UPDATE outbound_messages SET state='bounced',failure=?,updated_at=? WHERE id=?").bind(`${report.status} ${report.diagnostic}`.trim(),at,message.id),
  ...(isRecordMailDatabase(mail)?[db.prepare("UPDATE record_mail_obligations SET closed_at=?,closed_reason='Delivery problem' WHERE message_id=? AND closed_at IS NULL").bind(at,message.id)]:[]),
  audit(db,actor,'message.returned','message',message.id,{status:report.status,permanent:report.permanent},at),
 ];
}
