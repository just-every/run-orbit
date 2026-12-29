import {matchedRows,pipedrivePages,savedHubSpotPage,type ConnectedPage} from './connected-privacy';
import {inputMailboxes,intakePrivacy,textMailboxes} from '../records/intake-privacy';
import {sha256,type ImportPlan,type D1Sql} from '../../../modules/import-kit/d1/index';
/** The uploaded bytes can expand beyond D1's single-value bound in a plan. Keep exact review bytes in bounded private chunks. */
export function reviewStatements(db:D1Database,id:string,actor:string,plan:ImportPlan,authority:D1Sql){
 const json=JSON.stringify(plan),chunks:string[]=[];
 for(let start=0;start<json.length;){let end=Math.min(start+300_000,json.length);if(end<json.length&&/[\uD800-\uDBFF]/.test(json[end-1]))end--;chunks.push(json.slice(start,end));start=end;}
 const manifest=JSON.stringify({chunks:chunks.length,sha256:sha256(json),screened:true}),fence=()=>db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'crm_review_authority',NULL WHERE NOT (${authority.sql})`).bind(...authority.params??[]);
 return [fence(),db.prepare('INSERT INTO crm_import_reviews(id,actor_id,namespace,fingerprint,plan_json,created_at) VALUES(?,?,?,?,?,?)').bind(id,actor,plan.namespace,plan.fingerprint,manifest,new Date().toISOString()),...chunks.map((body,ordinal)=>db.prepare('INSERT INTO crm_import_review_chunks VALUES(?,?,?)').bind(id,ordinal,body)),fence()];
}
export async function reviewPlan(db:D1Database,id:string,manifest:string){
 if(manifest==='null')return manifest;
 const expected=JSON.parse(manifest),chunks=(await db.prepare('SELECT ordinal,body FROM crm_import_review_chunks WHERE review_id=? ORDER BY ordinal').bind(id).all<{ordinal:number;body:string}>()).results;
 if(chunks.length!==expected.chunks||chunks.some((chunk,index)=>chunk.ordinal!==index))throw new Error('Saved review chunks are incomplete.');
 const body=chunks.map(chunk=>chunk.body).join('');if(sha256(body)!==expected.sha256)throw new Error('Saved review changed. Run a new dry run.');return body;
}

/** A dry run from before address screening may have been made *after*
 * the erasure, so the withdrawal at deletion time could not reach it.
 * Keep job custody intact for reversal. Never publish that review again. */
export async function screenedReview(db:D1Database,id:string,manifest:string,authority:D1Sql,checkedPull=false){
 const body=await reviewPlan(db,id,manifest);
 if(body==='null')return body;
 const screened=JSON.parse(manifest).screened;
 if(screened&&checkedPull)return body;
 async function withdraw(){
  // Only an unstarted review can discard the upload here. An applied
  // job or pending safety step must keep its reversal and stop evidence.
  await db.batch([
   db.prepare(`UPDATE crm_import_reviews SET plan_json='null',fingerprint=''
    WHERE id=? AND plan_json=? AND job_id IS NULL AND safety_pending=0 AND (${authority.sql})`)
    .bind(id,manifest,...authority.params??[]),
   db.prepare(`UPDATE crm_import_hubspot_reviews SET summary_json='null' WHERE review_id=?
    AND EXISTS(SELECT 1 FROM crm_import_reviews WHERE id=? AND plan_json='null')`).bind(id,id),
   db.prepare(`DELETE FROM crm_import_review_chunks WHERE review_id=?
    AND EXISTS(SELECT 1 FROM crm_import_reviews WHERE id=? AND plan_json='null' AND job_id IS NULL AND safety_pending=0)`).bind(id,id),
  ]);
  return 'null';
 }
 const plan=JSON.parse(body) as ImportPlan;
 // The provider can have been disconnected, or the old HubSpot writer
 // interrupted before linking the review. Its exact originals still exist
 // independently of the pull. A screened CSV alone cannot vouch for them.
 if(!checkedPull){
  const pages:ConnectedPage[]=[];
  for(const artifact of plan.source.artifacts){
   if(artifact.original?.status!=='available')continue;
   const {base64}=artifact.original,decode=()=>Buffer.from(base64,'base64').toString('utf8');
   if(artifact.name==='pipedrive-source.json')pages.push(...pipedrivePages(decode()));
   else if(artifact.name.startsWith('hubspot/page-'))pages.push(savedHubSpotPage(decode()));
  }
  if(await matchedRows(db,plan.namespace,pages))return withdraw();
 }
 if(screened)return body;
 const privacy=await intakePrivacy(db);
 if(!privacy.marked)return body;
 if((await privacy.matches(inputMailboxes(plan.entries))).size)return withdraw();
 for(const artifact of plan.source.artifacts){
  if(artifact.original?.status!=='available')continue;
  const bytes=Buffer.from(artifact.original.base64,'base64').toString('utf8');
  if((await privacy.matches(textMailboxes(bytes))).size)return withdraw();
 }
 return body;
}
