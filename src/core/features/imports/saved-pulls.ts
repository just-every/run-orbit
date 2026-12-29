import {importAuthority,type ImportActor} from './authority';
import {matchedRows,pipedrivePages,savedHubSpotPage} from './connected-privacy';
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
