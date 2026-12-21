import {recordProviderConflict} from './provider-conflicts';

export type HeldOutcome='pending'|'unlinked'|'conflict';
export type ReturnOutcome=HeldOutcome|'applied'|'duplicate-of-applied';

/**
 * Keep the existing raw digest for applied events (also checked by evidence readers).
 * A tagged digest reserves a held identity without ever certifying application.
 * The receipt and business effects always share the same unique insert and batch.
 */
export function returnReceipt(db:D1Database,id:string,hash:string,replyId?:string){
 const insert=(at:string,held?:HeldOutcome)=>db.prepare(
  'INSERT INTO mail_provider_events(id,payload_hash,created_at) VALUES(?,?,?)'
 ).bind(id,held?`${held}:${hash}`:hash,at);
 async function replay():Promise<ReturnOutcome|undefined>{
  const row=await db.prepare('SELECT payload_hash FROM mail_provider_events WHERE id=?').bind(id).first<{payload_hash:string}>();
  if(!row)return;
  for(const held of ['pending','unlinked','conflict'] as const)if(row.payload_hash===`${held}:${hash}`)return held;
  if(row.payload_hash!==hash){
   await recordProviderConflict(db,id,row.payload_hash.replace(/^(pending|unlinked|conflict):/,''),hash,replyId?'sendgrid-replies':'sendgrid-events');
   return 'conflict';
  }
  // Older Parse receipts also covered held evidence. Require a surviving linked signal.
  if(replyId&&!await db.prepare(`SELECT 1 FROM signals s JOIN signal_links l ON l.signal_id=s.id
   WHERE s.source_id='sendgrid-replies' AND s.source_event_id=? AND s.payload_hash=?`).bind(replyId,hash).first())return 'unlinked';
  return 'duplicate-of-applied';
 }
 async function commit(statements:D1PreparedStatement[],outcome:ReturnOutcome):Promise<ReturnOutcome>{
  try{await db.batch(statements);return outcome;}
  catch(error){
   const winner=await replay();
   if(!winner)throw error;
   return winner;
  }
 }
 return {insert,replay,commit};
}
