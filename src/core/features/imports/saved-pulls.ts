import type {D1Sql,ImportPlan} from '../../../modules/import-kit/d1/index';
import {reviewPlan} from './reviews';
import {inputMailboxes,intakePrivacy,textMailboxes} from '../records/intake-privacy';
import {importAuthority,type ImportActor} from './authority';
import {matchedRows,pipedrivePages,savedHubSpotPage,type ConnectedPage} from './connected-privacy';
import type {Page,Pull as HubSpotPull} from './hubspot/inventory';
import type {Pull as PipedrivePull} from './pipedrive/checkpoint';
import {RecordError} from '../records/shared';

type Vendor='hubspot'|'pipedrive';

/** A pull can have several dry runs, or already have lost its review.
 * Discard only staging for this pull. Leave committed jobs, stop fences
 * and their reversal evidence intact for the owner's reconciliation. */
async function withdraw(db:D1Database,actor:ImportActor,vendor:Vendor,pull:HubSpotPull|PipedrivePull,count:number){
 const authority=importAuthority(actor);
 const error=`Withdrawn after erasure. ${count} saved source ${count===1?'row matched':'rows matched'}. Check earlier imports with the owner. Start a new screened pull or use screened CSV files for the remaining customers and their links.`;
 const linked=`SELECT review_id FROM crm_import_${vendor}_reviews WHERE pull_id=?`;
 const pending=`id IN (${linked}) AND job_id IS NULL AND safety_pending=0`;
 const version='version' in pull?'version':'checkpoint';
 await db.batch([
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'crm_pull_withdrawal',NULL
   WHERE NOT (${authority.sql}) OR NOT EXISTS(SELECT 1 FROM crm_import_${vendor}_pulls
    WHERE id=? AND actor_id=? AND ${version}=?)`).bind(...authority.params!,pull.id,actor.operatorId,'version' in pull?pull.version:pull.checkpoint),
  ...vendor==='hubspot'?[
   db.prepare('DELETE FROM crm_import_hubspot_pages WHERE pull_id=?').bind(pull.id),
   db.prepare("UPDATE crm_import_hubspot_reviews SET summary_json='null' WHERE pull_id=?").bind(pull.id),
   db.prepare("UPDATE crm_import_hubspot_pulls SET state='withdrawn',queue_json='[]',retry_at=NULL,error=? WHERE id=?").bind(error,pull.id),
  ]:[
   db.prepare("UPDATE crm_import_pipedrive_pulls SET state='withdrawn',snapshot_json='{}',cursor=NULL,next_at=NULL,error=?,version=version+1 WHERE id=?").bind(error,pull.id),
  ],
  db.prepare(`DELETE FROM crm_import_review_chunks WHERE review_id IN (SELECT id FROM crm_import_reviews WHERE ${pending})`).bind(pull.id),
  db.prepare(`UPDATE crm_import_reviews SET plan_json='null',fingerprint='' WHERE ${pending}`).bind(pull.id),
 ]);
 return error;
}

export async function savedHubSpot(db:D1Database,actor:ImportActor,id:string){
 const pull=await db.prepare('SELECT * FROM crm_import_hubspot_pulls WHERE id=? AND actor_id=?').bind(id,actor.operatorId).first<HubSpotPull>();
 if(!pull)throw new RecordError(404,'HubSpot pull not found.');
 const pages=(await db.prepare('SELECT ordinal,path,page_json FROM crm_import_hubspot_pages WHERE pull_id=? ORDER BY ordinal').bind(id).all<Page>()).results;
 const count=await matchedRows(db,`orbit:hubspot:HubSpot ${pull.portal_id}`,pages.map(page=>savedHubSpotPage(page.page_json)));
 if(!count){
  if(pull.state!=='withdrawn'&&(pages.length!==pull.checkpoint||pages.some((page,index)=>page.ordinal!==index)))
   throw new RecordError(409,'HubSpot pages are incomplete. Check the saved pull and use a new screened export.');
  return {...pull,pages,removed:false};
 }
 const error=await withdraw(db,actor,'hubspot',pull,count);
 return {...pull,pages:[],removed:true,state:'withdrawn',queue_json:'[]',retry_at:null,error};
}

export async function savedPipedrive(db:D1Database,actor:ImportActor,id:string){
 const pull=await db.prepare('SELECT * FROM crm_import_pipedrive_pulls WHERE id=? AND actor_id=?').bind(id,actor.operatorId).first<PipedrivePull>();
 if(!pull)throw new RecordError(404,'Pipedrive source pull not found.');
 const count=await matchedRows(db,`orbit:pipedrive:company-${pull.account_id}`,pipedrivePages(pull.snapshot_json));
 if(!count)return {...pull,removed:false};
 const error=await withdraw(db,actor,'pipedrive',pull,count);
 return {...pull,removed:true,state:'withdrawn',version:pull.version+1,snapshot_json:'{}',cursor:null,next_at:null,error};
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
