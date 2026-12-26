import {eraseImportOwnerNotices} from './owner-notices';
import type {ContactErasureLinks} from '../records/erasure-identity';
import { eraseD1ImportTarget,type D1Sql,type D1ImportContext,type D1RelatedErasure } from '../../../modules/import-kit/d1/index';
import {targets,sql} from './targets';
import {nativeId} from './source';
import {containsMailbox,withdrawImportReviews} from './review-erasure';
import {redactImportedNativeCopies} from './native-erasure';
/** Keep native erasure and the Kit's source withdrawal in the same final D1 transaction. */
export function captureImportErasure(database:D1Database){
 const queries=new WeakMap<object,D1Sql>();
 function statement(native:D1PreparedStatement,query:D1Sql):D1PreparedStatement{
  const proxy=new Proxy(native,{get(target,key){if(key==='bind')return(...params:any[])=>statement(target.bind(...params),{sql:query.sql,params});const value=(target as any)[key];return typeof value==='function'?value.bind(target):value;}});queries.set(proxy,query);return proxy;
 }
 const db=new Proxy(database,{get(target,key){if(key==='prepare')return(text:string)=>statement(target.prepare(text),{sql:text,params:[]});const value=(target as any)[key];return typeof value==='function'?value.bind(target):value;}});
 return{db,queries};
}
export function erasureContext(db:D1Database,actor:string,sessionId?:string):D1ImportContext{return{destination:'workspace',namespace:'orbit-privacy-erasure',mappingVersion:'orbit-csv-v1',originalErasurePolicy:'withdraw-all-job-artifacts',storage:{database:db,targets},authorization:{principalId:actor,predicate:()=>sql("EXISTS(SELECT 1 FROM operators o JOIN access_memberships m ON m.operator_id=o.id WHERE o.id=? AND o.status='active' AND m.workspace_id='workspace' AND m.status='active' AND m.role='legacy_operator' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=o.id)) AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import')) AND (? IS NULL OR EXISTS(SELECT 1 FROM sessions WHERE id=? AND operator_id=? AND revoked_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')))",actor,sessionId??null,sessionId??null,actor)}};}

/** A merge moves live links to the survivor. Import receipts and originals
 * still address the individual records the operator brought in. */
export async function prepareContactImportErasure(db:D1Database,actor:string,id:string,emails:string[],links:ContactErasureLinks,sessionId?:string){
 const context=erasureContext(db,actor,sessionId);
 const {contacts}=links,ids=JSON.stringify([...contacts]);
 await db.batch([...contacts].map(contact=>eraseImportOwnerNotices(db,'contact',contact)));
 for(const contact of contacts)await eraseD1ImportTarget('contact-owner',contact,targets.remove('workspace','contact-owner',contact),context);
 const references=(await db.prepare("SELECT id FROM crm_import_references WHERE (record_kind='contact' AND record_id IN(SELECT value FROM json_each(?))) OR lower(mailbox) IN(SELECT value FROM json_each(?))").bind(ids,JSON.stringify(emails.map(e=>e.toLowerCase()))).all<{id:string}>()).results;
 for(const reference of references)await eraseD1ImportTarget('reference',reference.id,targets.remove('workspace','reference',reference.id),context);
 const copies=(await db.prepare("SELECT id,original_json FROM crm_import_targets WHERE kind='note'").all<{id:string;original_json:string}>()).results;
 const linked=new Set((await db.prepare("SELECT timeline_entry_id FROM timeline_entry_records WHERE record_type='contact' AND record_id=?").bind(id).all<{timeline_entry_id:string}>()).results.map(r=>r.timeline_entry_id));
 // Task-created entries belong to the task and series. The final
 // contact erasure withdraws all projections in its atomic native transaction.
 const notes=copies.filter(copy=>{
  const value=JSON.parse(copy.original_json);
  return !value.taskId&&(linked.has(copy.id)||value.links.some((link:any)=>link.record_type==='contact'&&contacts.has(link.record_id))||containsMailbox(copy.original_json,emails));
 });
 for(const copy of notes)await eraseD1ImportTarget('note',copy.id,targets.remove('workspace','note',copy.id),context);
 const stops=(await db.prepare('SELECT id,value_json FROM crm_import_stops').all<{id:string;value_json:string}>()).results;
 for(const stop of stops){
  const value=JSON.parse(stop.value_json);
  if(value.records?.some((record:string)=>contacts.has(record))||emails.some(email=>value.emails.includes(email.toLowerCase())))await eraseD1ImportTarget('suppression',stop.id,[sql('DELETE FROM crm_import_stops WHERE id=?',stop.id)],context);
 }

 const {statements,taskIds,linkedDeals}=await redactImportedNativeCopies(db,id,emails,links);
 const records=new Set([...contacts,...notes.map(note=>note.id),...taskIds]);
 const reviews=await withdrawImportReviews(db,id,emails,records);
 // A repeat import has no effect to follow, only the earlier native record ID.
 // For the original row, derive the same ID as the planner, even without email.
 const related:D1RelatedErasure={
  source:({namespace,kind,sourceId,payload})=>{
   if(records.has((payload as {record?:string}|null)?.record??''))return true;
   if(kind==='contact'&&contacts.has(nativeId(namespace,kind,sourceId)))return true;
   if(kind==='deal'&&linkedDeals.has(nativeId(namespace,kind,sourceId)))return true;
   if(['task','task-series','task-entry'].includes(kind)&&taskIds.has(nativeId(namespace,'task',sourceId)))return true;
   return containsMailbox(JSON.stringify(payload),emails);
  },
  original:bytes=>containsMailbox(Buffer.from(bytes).toString('utf8'),emails)
 };
 return {
  taskIds,reviewIds:reviews.affected,
  erase:(native:D1Sql[])=>eraseD1ImportTarget('contact',id,[...statements,...native,
   sql("DELETE FROM crm_import_targets WHERE kind='contact' AND id IN(SELECT value FROM json_each(?))",ids),
   ...reviews.statements],context,related)
 };
}
