import {canonicalJson,eraseD1ImportTarget,sha256,type D1ImportContext,type ImportPlan,type SourceRecord} from '../../../modules/import-kit/d1/index';
import {loadPlans} from '../../../modules/import-kit/d1/plans';
import {parseCsv} from '../../shared/csv';
import {defaultMapping} from './contracts';
import {erasedSources} from './erased-rows';
import {ids} from './source';
import {reviewHeaders,withdrawReviews} from './review-erasure';
import {reviewPlan} from './reviews';

// A rejected deal has no target. Old plans still identify the exact
// zero-effect source and record Orbit's refusal separately from file text.
// Never treat the display quote (possibly shortened) as a contact ID.
const start='This row belongs to contact “',end='”, which was erased in Orbit.';
const missing='This row names a contact ID that is not in the contacts file, nor in an earlier import with this name. Add that file, or check the ID.';
const key=({namespace,kind,sourceId}:SourceRecord)=>canonicalJson([namespace,kind,sourceId]);
async function refusals(db:D1Database,plan:ImportPlan){
 const refused:SourceRecord[]=[],unknown=new Map<SourceRecord,string[]>();
 const files=new Map<string,{rows:string[][];column:number;separator?:string}>();
 for(const {source,rejection,effects} of plan.entries){
  const payload=source.payload as {rejected?:boolean;reviewColumns?:Record<string,number>};
  if(source.kind!=='deal'||effects.length||payload?.rejected!==true)continue;
  if(rejection?.startsWith(start)&&rejection.endsWith(end)){refused.push(source);continue;}
  // Without a contacts file .68 reported only a missing link. Require
  // the original row, a named contact column and a matching anonymous
  // source receipt in this account. Text elsewhere is not a link.
  if(rejection!==missing||!source.location.row||!plan.namespace.startsWith('orbit:csv:'))continue;
  const artifact=plan.source.artifacts.find(a=>a.sha256===source.artifactHash&&a.name===source.location.artifact);
  if(artifact?.original?.status!=='available')continue;
  let file=files.get(artifact.name);
  if(!file){
   const rows=parseCsv(Buffer.from(artifact.original.base64,'base64').toString('utf8').replace(/^\uFEFF/,''));
   const column=rows[0].indexOf(defaultMapping('csv','deal',rows[0]).contact_ids);
   // A separator belongs to the file. If no mapped row retained it,
   // punctuation inside an external ID cannot establish two links.
   const mapped=plan.source.records.find(r=>r.location.artifact===artifact.name&&r.artifactHash===artifact.sha256
    &&typeof (r.payload as {separator?:string})?.separator==='string');
   file={rows,column,separator:(mapped?.payload as {separator?:string})?.separator};
   files.set(artifact.name,file);
  }
  const {rows,column,separator}=file;
  if(column<0||Object.values(payload.reviewColumns??{}).includes(column))continue;
  const cell=rows[source.location.row-1]?.[column]?.trim();
  if(cell)unknown.set(source,separator?ids(cell,separator):[cell]);
 }
 if(unknown.size){
  const contactIds=[...new Set([...unknown.values()].flat())];
  const {marked,held}=await erasedSources(db,plan.namespace,contactIds.map(id=>({kind:'contact',id})));
  for(const [source,named] of unknown)if(named.some(id=>marked.has('contact:'+id)&&!held.has('contact:'+id)))refused.push(source);
 }
 return refused;
}

// Either end survives a chunk boundary. Check the decoded entry before
// withdrawing anything, including when a note happens to quote the error.
const fragments=[start,end,'This row names a contact ID','not in the contacts file'];
const candidate=(text:string)=>'('+fragments.map((_,index)=>`instr(${text},?${index+1})>0`).join(' OR ')+')';
export async function repairRefusedDealLinks(db:D1Database,context:D1ImportContext){
 const [chunks,jobs]=await db.batch<{id:string}>([
  db.prepare(`SELECT DISTINCT review_id AS id FROM crm_import_review_chunks WHERE ${candidate('body')}`).bind(...fragments),
  db.prepare(`SELECT id FROM ik_jobs WHERE destination='workspace' AND (${candidate('plan_json')}
   OR id IN(SELECT job_id FROM ik_d1_plan_chunks WHERE ${candidate('body')}))`).bind(...fragments)
 ]);
 if(!chunks.results.length&&!jobs.results.length)return;
 const reviews=await reviewHeaders(db),affected:string[]=[],sources=new Set<string>();
 const candidates=new Set(chunks.results.map(row=>row.id));
 for(const review of reviews){
  if(!candidates.has(review.id)||review.plan_json==='null')continue;
  const plan:ImportPlan=JSON.parse(await reviewPlan(db,review.id,review.plan_json));
  const entries=await refusals(db,plan);
  if(entries.length)affected.push(review.id);
  for(const source of entries)sources.add(key(source));
 }
 // A prior erasure may already have withdrawn the review. Inspect job
 // custody independently, including plans too large for one D1 value.
 for(const {id} of jobs.results){
  const row=await db.prepare('SELECT id,plan_json FROM ik_jobs WHERE id=?').bind(id).first();
  if(!row)throw new Error('Import changed during erasure. Reopen the review.');
  const plan=(await loadPlans([row],db)).get(id)!;
  for(const source of await refusals(db,plan))sources.add(key(source));
 }
 if(!sources.size)return;
 // Bind these refusals to a separate erasure receipt. Only the rejected
 // sources are severed. The Kit withdraws originals and preserves the
 // other entries' checkpoints, provenance and undo evidence.
 const receipt='refused-deal-links:'+sha256(canonicalJson([...sources].sort()));
 await eraseD1ImportTarget('reference',receipt,withdrawReviews(reviews,affected),context,{
  source:record=>record.kind==='deal'&&sources.has(key(record))
 });
}
