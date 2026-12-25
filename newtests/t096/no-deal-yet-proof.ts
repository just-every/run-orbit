import assert from 'node:assert/strict';
import {createApp} from '../../tests/support/app';
import {createId} from '../../src/core/shared/ids';
import {legacyDatabase} from '../../src/core/features/access/legacy-database';
import {withStageNames} from '../../src/core/features/agent-door/deal-context';
import {collaborator,nativeRecord,type fixture} from './fixture';

type Fixture=Awaited<ReturnType<typeof fixture>>;
const at=()=>new Date(Date.now()-60_000).toISOString();

async function entry(f:Fixture,deal:string,kind:string,actor:'agent'|'operator'){
 const id=createId();
 await f.db.batch([
  f.db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,?,?,?,?,?,'native','{}')").bind(id,kind,at(),at(),actor,f.nativeOperator.operatorId),
  f.db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'opportunity',?)").bind(id,deal)]);
 return id;
}
async function answered(f:Fixture,deal:string){
 const id=createId();
 await f.db.batch([
  f.db.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES('sendgrid-replies','Synthetic replies','mail_provider',1,?,?)").bind(at(),at()),
  f.db.prepare("INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,'sendgrid-replies',?,'email.replied','Synthetic answer',?,?,'hash','observed','Address',?,'{}')").bind(id,id,at(),at(),at()),
  f.db.prepare("INSERT INTO signal_links(signal_id,record_type,record_id,linking_basis,linked_at) VALUES(?,'opportunity',?,'Address',?)").bind(id,deal,at())]);
}

/** Open deals in each state that decides whether there is a deal yet; some rest on what only full operators read. */
async function approachedDeals(f:Fixture,reader:string){
 const deals:Record<string,string>={};
 for(const title of ['written','priced','typed','answered','noted aloud','noted privately','costed','forecast','researched only']){
  const id=deals[title]=(await nativeRecord(f,'opportunity',{title:`Approach ${title}`})).ref.id;
  if(title!=='typed')await f.db.prepare("UPDATE timeline_entries SET actor_type='agent' WHERE kind='record.created' AND id IN(SELECT timeline_entry_id FROM timeline_entry_records WHERE record_type='opportunity' AND record_id=?)").bind(id).run();
  if(title!=='researched only')await entry(f,id,'message.accepted','agent');
 }
 await f.db.prepare("UPDATE opportunities SET queue_state='now' WHERE title LIKE 'Approach %'").run();
 await f.db.prepare('UPDATE opportunities SET value_cents=5000 WHERE id=?').bind(deals.priced).run();
 await answered(f,deals.answered!);
 for(const title of ['noted aloud','noted privately']){
  await f.admin.grant(await f.nativeContext(),{subjectKind:'operator',subjectId:reader,resourceType:'opportunity',resourceId:deals[title]!,actions:['graph.read','entries.read'],fields:['*'],purpose:'Read notes on this deal',expiresAt:null});
  const note=await entry(f,deals[title]!,'manual.note','operator');
  if(title==='noted privately')await f.db.prepare("INSERT INTO entry_privacy(source,entry_id,author_id) VALUES('entry',?,?)").bind(note,f.nativeOperator.operatorId).run();
 }
 await f.db.prepare("INSERT INTO cost_entries(id,revision,kind,opportunity_id,incurred_on,amount_cents,currency,recorded_at) VALUES(?,1,'job',?,?,100,'USD',?)").bind(createId(),deals.costed,at().slice(0,10),at()).run();
 await f.db.prepare("INSERT INTO forecast_revisions VALUES(?,'workspace','deal',?,?,1,'{}',?,'Reviewed',?)").bind(createId(),deals.forecast,deals.forecast,f.nativeOperator.operatorId,at()).run();
 const company=await nativeRecord(f,'company',{name:'Researched company'});
 await f.db.prepare('INSERT INTO prospect_candidates VALUES(?,NULL,?,1,?,?)').bind(company.ref.id,deals['researched only'],at(),at()).run();
 return deals;
}

const operations='/api/v2/workspaces/workspace/operations';
const month=(offset:number)=>{const now=new Date();return new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+offset,1)).toISOString().slice(0,7);};
const sales={version:1,from:month(-1),through:month(1)},metric={version:1,from:new Date(Date.now()-864e5).toISOString(),through:new Date(Date.now()+864e5).toISOString()};
const definition={name:'Open deals',description:'Open deals',aggregation:'count',unit:'records',sourceTypes:['opportunity'],sourceOperation:'graph.read',sourceFields:['title'],currency:null,missingPolicy:'incomplete',lateArrival:'recompute',attributionModel:'none',attributionWindowDays:30,filters:{lifecycle:'open'}};
const pipeline=(result:any)=>{const {totals}=result.sections.find((section:any)=>section.measure==='pipeline'),value=(key:string)=>totals.find((total:any)=>total.key===key)?.value??0;return {deals:value('deals'),approached:value('approached')};};
const counted=(result:any)=>({deals:result.values.value,approached:Number(result.incompleteReasons.map((reason:string)=>/no deal yet: (\d+)/.exec(reason)?.[1]).find(Boolean)??0)});

/** Every place that lists, searches or counts deals opens for a collaborator, agrees with the others, and tells them
 * nothing of a private note, a cost, a forecast or prospect evidence. A full operator's answer weighs all of these. */
export async function noDealYetProof(f:Fixture){
 const viewer=await collaborator(f,'analyst'),deals=await approachedDeals(f,viewer.operator.operatorId),names=new Map(Object.entries(deals).map(([name,id])=>[id,name]));
 const app=createApp({database:f.db,assets:{fetch:async()=>new Response('')}});
 const caller=(cookie:string)=>async(path:string,body?:unknown,status=200)=>{const response=await app.request('https://orbit.test'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:'https://orbit.test','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}),text=await response.text();assert.equal(response.status,status,`${path}: ${text}`);return JSON.parse(text);};
 const owner=caller(f.cookie),reader=caller(viewer.cookie);
 await owner(`${operations}/metrics/templates/open-opportunities`,{});await owner(`${operations}/metrics`,{id:'open-deals',version:1,definition,sharing:{audience:'workspace',operatorIds:[]}});await owner(`${operations}/reports/suite/sales-monthly`,{});
 const openDeals=(await f.db.prepare("SELECT count(*) AS n FROM opportunities WHERE lifecycle='open'").first<number>('n'))!;

 const everywhere=async(call:typeof owner,actor:Awaited<ReturnType<Fixture['context']>>,expected:string[])=>{
  const among=(rows:any[],flag:string)=>{const own=rows.filter(row=>names.has(row.id));assert.equal(own.length,names.size,'the list keeps everyone');return own.filter(row=>row[flag]).map(row=>names.get(row.id)).sort();};
  for(const path of ['','?lifecycle=open','?q=Approach'])assert.deepEqual(among((await call('/api/v1/records/opportunity'+path)).records,'no_deal_yet'),expected,'records'+path);
  assert.deepEqual(among((await call('/api/v1/opportunities/now')).opportunities,'noDealYet'),expected,'the queue');
  const records=await Promise.all([...names.keys()].map(id=>f.graph.getRecord(actor,{...f.scope,type:'opportunity',id},[])));
  assert.deepEqual(among((await withStageNames({access:f.access,actor},records)).map(record=>({...record,id:record.ref.id})),'no_deal_yet'),expected,'what an agent is given');
  const total={deals:openDeals-expected.length,approached:expected.length};
  assert.deepEqual(counted(await call(`${operations}/metrics/templates/open-opportunities/preview`,{version:1})),total,'the open deals report');
  assert.deepEqual(counted(await call(`${operations}/metrics/open-deals/preview`,metric)),total,'a report of one’s own');
  assert.deepEqual(pipeline(await call(`${operations}/reports/sales-monthly/preview`,sales)),total,'the sales report');
  await call('/api/v1/today');await call(`/api/v1/records/opportunity/${deals.written}`);
  return total;
 };
 await everywhere(owner,await f.nativeContext(),['researched only','written']);
 const context=await f.access.resolveOperatorContext(viewer.operator,'workspace',createId()),total=await everywhere(reader,context,['costed','forecast','noted privately','written']);

 // A saved result was weighed with all its author reads; a collaborator who opens it is told only their own answer.
 const save=async(path:string,input:object)=>{const {reviewHash}=await owner(`${operations}/${path}/preview`,input);return (await owner(`${operations}/${path}/snapshots`,{...input,reviewHash})).id;};
 const [open,monthly]=[await save('metrics/open-deals',metric),await save('reports/sales-monthly',sales)];
 assert.equal(counted(await owner(`${operations}/snapshots/${open}`)).approached,2);assert.equal(counted(await reader(`${operations}/snapshots/${open}`)).approached,0);
 assert.deepEqual(pipeline(await reader(`${operations}/snapshots/${monthly}`)),total);
 for(const path of ['/api/v2/workspaces/workspace/forecast','/api/v2/workspaces/workspace/sources/results','/api/v1/records/views/opportunity'])await reader(path,undefined,403);

 // D1 refuses a condition deeper than 100. What a collaborator may read leaves a query a good third of that.
 const scoped=legacyDatabase(f.db,context),within=(sql:string)=>`SELECT ${'NOT('.repeat(35)}EXISTS(${sql})${')'.repeat(35)} AS answer`;
 for(const table of ['opportunities','signals','timeline_entries','drafts','outbound_messages','notifications','audit_entries','evaluation_contributions','recommendation_evidence'])await scoped.prepare(within(`SELECT 1 FROM ${table}`)).first();
}
