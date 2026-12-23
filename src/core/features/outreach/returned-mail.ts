import {messageMailDatabase, isRecordMailDatabase} from './record-mail-storage';

export interface ReturnedMessage {id:string;opportunity_id:string|null;contact_id:string|null;recipient_email:string;state:string}
/** What the returned mail says: an enhanced status code and the receiving system's words. */
export interface ReturnReport {status:string;diagnostic:string}

const fields='id,opportunity_id,contact_id,recipient_email,state';
const find=(where:string)=>`SELECT ${fields} FROM outbound_messages WHERE ${where} UNION ALL SELECT ${fields} FROM record_mail_outbound_messages WHERE ${where}`;

/** The Orbit send a returned mail quotes. Both mail stores hold sends; the returned mail must name the same recipient. */
export async function returnedMessage(db:D1Database,messageHeaderId:string,recipient:string){
 const rows=(await db.prepare(find('message_id=?1 AND lower(trim(recipient_email))=?2')).bind(messageHeaderId,recipient.trim().toLowerCase()).all<ReturnedMessage>()).results;
 return rows.length===1?rows[0]!:null;
}

export function sentMessage(db:D1Database,id:string){return db.prepare(find('id=?1')).bind(id).first<ReturnedMessage>();}

/** The send itself came back. What that means for the person and the deal is the caller's. */
export async function returnedStatements(db:D1Database,message:ReturnedMessage,report:ReturnReport,at:string):Promise<D1PreparedStatement[]>{
 const mail=await messageMailDatabase(db,message.id);
 return [
  mail.prepare("UPDATE outbound_messages SET state='bounced',failure=?,updated_at=? WHERE id=? AND state IN('accepted','delivered')").bind(`${report.status} ${report.diagnostic}`.trim(),at,message.id),
  ...(isRecordMailDatabase(mail)?[db.prepare("UPDATE record_mail_obligations SET closed_at=?,closed_reason='Delivery problem' WHERE message_id=? AND closed_at IS NULL").bind(at,message.id)]:[]),
 ];
}
