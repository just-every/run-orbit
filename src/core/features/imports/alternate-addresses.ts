import type {ImportPlan} from '../../../modules/import-kit/d1/index';
import {parseCsv} from '../../shared/csv';
import {reviewPlan} from './reviews';
import {email} from './source';

/** Only a published source row tied to this contact (or a merged one) can
 * name an alternate address. Never infer one from notes or other people in
 * the same file. Read the private original while it is still available. */
export async function alternateAddresses(db:D1Database,contact:string){
 const links=await db.prepare(`WITH people(id) AS (
  SELECT ? UNION SELECT retired_id FROM record_merge_claims WHERE record_type='contact' AND survivor_id=?
 ) SELECT r.id,r.plan_json,p.source_identity FROM ik_provenance p JOIN crm_import_reviews r ON r.job_id=p.job_id
 WHERE p.destination='workspace' AND p.reversed=0 AND r.plan_json<>'null' AND
 ((p.target_kind='contact' AND p.target_id IN people) OR (p.target_kind='reference' AND p.target_id IN
 (SELECT id FROM crm_import_references WHERE record_kind='contact' AND record_id IN people)))`)
 .bind(contact,contact).all<{id:string;plan_json:string;source_identity:string}>();
 const found=new Set<string>();
 function include(value:unknown){
  if(typeof value!=='string')return;
  for(const part of value.split(/[;,|]/)){const address=email(part.trim());if(address)found.add(address);}
 }
 for(const [id,manifest] of new Map(links.results.map(row=>[row.id,row.plan_json]))){
  const sources=new Set(links.results.filter(row=>row.id===id).map(row=>row.source_identity));
  const plan=JSON.parse(await reviewPlan(db,id,manifest)) as ImportPlan;
  const rows=plan.entries.filter(entry=>sources.has(entry.identity)&&entry.source.kind==='contact').map(entry=>entry.source);
  const people=new Set(rows.map(row=>row.sourceId));
  for(const artifact of plan.source.artifacts){
   if(artifact.original?.status!=='available')continue;
   const {base64}=artifact.original,raw=()=>Buffer.from(base64,'base64').toString('utf8');
   if(artifact.name==='pipedrive-source.json'){
    for(const person of JSON.parse(raw()).persons??[])if(people.has(String(person.id))){
     const addresses=person.emails??person.email;
     if(Array.isArray(addresses))for(const item of addresses)include(item?.value);
    }
   }else if(artifact.name.startsWith('hubspot/page-')){
    const {job,data}=JSON.parse(raw());
    if(job.kind==='objects'&&job.object==='contacts')for(const person of data.results)
     if(people.has(person.id))include(person.properties?.hs_additional_emails);
   }else if(artifact.name.startsWith('contact/')){
    const [headers,...lines]=parseCsv(raw().replace(/^\uFEFF/,''));
    for(const [column,name] of headers.entries()){
     if(!/^(?:hs_additional_emails|(?:additional|alternate|secondary) email(?:s| address(?:es)?)?)$/i.test(name.trim()))continue;
     for(const row of rows)if(row.location.artifact===artifact.name&&row.location.row)include(lines[row.location.row-2]?.[column]);
    }
   }
  }
 }
 return [...found];
}
