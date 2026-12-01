import {preCallingCatalog,preDirectNotificationCatalog,preFormSubmissionNotificationCatalog,preQuoteCatalog} from '../../src/core/features/records/archive-generations';
import {preCaptureMailRuleCatalog} from '../../src/core/features/capture/archive';
import {preRecordMailCatalog} from '../../src/core/features/outreach/record-mail-archive';
import {preFormAssignmentCatalog} from '../../src/core/features/forms/archive';
import {preOwnershipCatalog} from '../../src/core/features/ownership/archive';
import {preDashboardCatalog} from '../../src/core/features/dashboards/archive';
import {preSlackCatalog} from '../../src/core/features/slack/archive';
import {preReportShareCatalog} from '../../src/core/features/analytics/archive-compatibility';
import assert from 'node:assert/strict';
import {releasedDatabase,releasedRuntime} from './released-database';
import {createApp} from '../../tests/support/app';
import {emailLinkSignIn} from '../../tests/support/email-link';
import {createId} from '../../src/core/shared/ids';
import {archiveCatalog,type ArchiveTable} from '../../src/core/features/records/archive-schema';
import {archiveSchemaObjects,type SchemaObjectTable} from '../../src/core/features/records/archive-schema-objects';
import {quoteArchiveTables} from '../../src/core/shared/archive-lineage';
import {foldDomainTables,foldExcludedTables,foldInstalledCatalog,foldSchemaHash,type FoldArchiveTable} from '../../src/core/features/records/archive-fold-catalog';
import {preForecastCatalog} from '../../src/core/features/records/forecast-archive-compatibility';
import {preOptOutCapabilityCatalog} from '../../src/core/features/records/archive-generations';
import {preLibraryCatalog} from '../../src/core/features/records/library-archive-compatibility';
import {validateFoldManifest} from '../../src/core/features/records/archive-fold-validation';
import {currentTable} from './renamed-tables';

/** Read historical schema without requiring the current generation's later tables. */
async function releasedCatalog(db:D1Database){
 const tables=(await archiveCatalog(db)).filter(table=>!foldExcludedTables.has(table.name)) as FoldArchiveTable[];
 const objects=(await db.prepare('SELECT tbl_name,type,name,sql FROM sqlite_master ORDER BY tbl_name,type,name').all<{tbl_name:string;type:string;name:string;sql:string|null}>()).results;
 for(const table of tables){table.objects=objects.filter(object=>object.tbl_name===table.name).map(({tbl_name,...object})=>object);if(table.name==='access_memberships')table.dependencies.push('access_collaborators');}
 const catalog:ArchiveTable[]=[];
 while(catalog.length<tables.length){const ready=tables.filter(table=>!catalog.includes(table)&&table.dependencies.every(name=>catalog.some(previous=>previous.name===name)));assert.ok(ready.length,'released catalog has an acyclic restore order');catalog.push(...ready);}
 (catalog[0] as SchemaObjectTable).schemaObjects=await archiveSchemaObjects(db);
 return catalog;
}

type TableSnapshot={name:string;columns:string[];rows:string[]};
const quote=(name:string)=>'"'+name.replaceAll('"','""')+'"';
async function rows(db:D1Database,table:Pick<TableSnapshot,'name'|'columns'>){return(await db.prepare(`SELECT ${table.columns.map(quote).join(',')} FROM ${quote(table.name)}`).all()).results.map(row=>JSON.stringify(row)).sort();}
async function snapshot(db:D1Database){
 const names=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name<>'d1_migrations' ORDER BY name").all<{name:string}>()).results;
 const tables:TableSnapshot[]=[];
 for(const {name} of names){const columns=(await db.prepare(`PRAGMA table_info(${quote(name)})`).all<{name:string}>()).results.map(column=>column.name);tables.push({name,columns,rows:await rows(db,{name,columns})});}
 return tables;
}
async function assertRetained(db:D1Database,tables:TableSnapshot[]){for(const table of tables){const name=await currentTable(db,table.name);assert.deepEqual(await rows(db,{...table,name}),table.rows,`prior rows and every existing field retained in ${name}`);}}
function manifestFor(catalog:ArchiveTable[],before:TableSnapshot[],schemaHash:string,exportedAt:string){const counts=new Map(before.map(table=>[table.name,table.rows.length]));return{format:'orbit-export',version:3,generation:'orbit-fold-1',schemaHash,exportedAt,tables:catalog.map(table=>({name:table.name,columns:table.columns.map(column=>column.name),rows:counts.get(table.name)!})),rows:catalog.reduce((sum,table)=>sum+counts.get(table.name)!,0),parts:1};}

export async function proveReleasedForecastUpgrade(){
 const target=await releasedDatabase();
 try{
  let db=target.db;const owner=createId(),stage=createId(),now=new Date().toISOString();
  await db.prepare('INSERT INTO owner_bootstrap VALUES(?,?,?,?,?,?,?,?,?)').bind('initial-owner',owner,'released@upgrade.test','Released owner','Released business','UTC','USD',JSON.stringify([{id:stage,name:'Review'}]),now).run();
  await db.prepare("INSERT INTO first_run_setup VALUES('workspace',?)").bind(now).run();
  const released=await releasedRuntime(target.directory,db),session=await emailLinkSignIn(db,'released@upgrade.test',{createIdentity:released.createOrbitIdentity});
  const app=released.app;
  const call=async(path:string,body?:unknown)=>{const response=await app.request('https://orbit.test/api/v1'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:session.cookie,Origin:'https://orbit.test','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.ok(response.ok,`${path}: ${response.status} ${await response.clone().text()}`);return response.json() as Promise<any>;};
  const company=await call('/records/company',{name:'Released company',primary_domain:'released.example'}),contact=await call('/records/contact',{name:'Released contact',email:'contact@released.example',company_id:company.id,contactability:'do_not_contact'});
  const deal=await call('/records/opportunity',{title:'Released deal',stage_id:stage,owner_id:owner,company_id:company.id,value_cents:734567,expected_close_at:'2026-11-20T00:00:00.000Z',contact_ids:[contact.id],primary_contact_id:contact.id});
  await call(`/records/opportunity/${deal.id}/entries`,{kind:'note',text:'Released customer commitment',occurredAt:now,contactIds:[contact.id]});
  await call('/tasks',{title:'Released review',recordType:'opportunity',recordId:deal.id,ownerId:owner,dueAt:'2026-11-18T10:00:00.000Z',priority:'high',type:'follow_up',notes:'Keep the reviewed commitment',recurrence:'weekly',timezone:'UTC',reminderMinutes:30});
  const draft=createId(),message=createId();
  await db.prepare('INSERT INTO drafts(id,opportunity_id,author_id,recipient_contact_id,recipient_email,subject,body,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(draft,deal.id,owner,contact.id,'contact@released.example','Released subject','Released reviewed body',now,now).run();
  await db.prepare("INSERT INTO outbound_messages(id,draft_id,revision,opportunity_id,operator_id,contact_id,recipient_email,subject,body,state,created_at,updated_at,idempotency_key,message_id,approved_at) VALUES(?,?,1,?,?,?,?,?,?,'cancelled',?,?,?,?,?)").bind(message,draft,deal.id,owner,contact.id,'contact@released.example','Released subject','Released reviewed body',now,now,message,`<${message}@orbit.test>`,now).run();
  const catalog=await releasedCatalog(db),schemaHash=await foldSchemaHash(catalog);
  const before=await snapshot(db);
  await target.upgrade('0049_opt_out_capabilities.sql');db=target.db;await assertRetained(db,before);
  const preceding=await snapshot(db),precedingCatalog=await releasedCatalog(db),precedingHash=await foldSchemaHash(precedingCatalog);
  const beforeQuoteTables=foldDomainTables.filter(name=>![...quoteArchiveTables,'company_contact_owner_rules'].includes(name));
  const beforeSequenceTables=beforeQuoteTables.filter(name=>name!=='sales_sequence_versions');
  const beforeLeadTables=beforeSequenceTables.filter(name=>!['record_leads','record_lead_entries'].includes(name));
  await target.upgrade('0091_zoom_meetings.sql');db=target.db;
  const beforeFormNotice=await snapshot(db),beforeFormNoticeCatalog=await foldInstalledCatalog(db,beforeLeadTables),beforeFormNoticeHash=await foldSchemaHash(beforeFormNoticeCatalog);
  await target.upgrade('0093_owner_signin_rer.sql');db=target.db;
  const beforeLeads=await snapshot(db),beforeLeadsCatalog=await foldInstalledCatalog(db,beforeLeadTables),beforeLeadsHash=await foldSchemaHash(beforeLeadsCatalog);
  await target.upgrade('0096_record_leads.sql');db=target.db;
  const beforeSequences=await snapshot(db),beforeSequencesCatalog=await foldInstalledCatalog(db,beforeSequenceTables),beforeSequencesHash=await foldSchemaHash(beforeSequencesCatalog);
  await target.upgrade('0097_sales_sequence_versions.sql');db=target.db;
  const beforeQuotes=await snapshot(db),beforeQuoteSchema=await foldInstalledCatalog(db,beforeQuoteTables);
  await target.upgrade('0100_company_contact_owner_rules.sql');db=target.db;
  await db.prepare("INSERT INTO company_contact_owner_rules VALUES(?,'fill')").bind(company.id).run();
  const beforeRuleReview=await snapshot(db),beforeRuleReviewCatalog=await foldInstalledCatalog(db);
  const priorRuleManifest=manifestFor(beforeRuleReviewCatalog,beforeRuleReview,await foldSchemaHash(beforeRuleReviewCatalog),now);
  await target.upgrade();db=target.db;
  await assertRetained(db,before);await assertRetained(db,preceding);
  assert.equal(await db.prepare('SELECT mode FROM company_contact_owner_rules WHERE company_id=?').bind(company.id).first('mode'),'fill');
  const installed=await foldInstalledCatalog(db),preDirect=preDirectNotificationCatalog(installed),currentRows=await snapshot(db);
  assert.deepEqual((await validateFoldManifest(db,manifestFor(installed,currentRows,await foldSchemaHash(installed),now))).inputCatalog,installed);
  assert.deepEqual((await validateFoldManifest(db,manifestFor(beforeLeadsCatalog,beforeLeads,beforeLeadsHash,now))).inputCatalog,beforeLeadsCatalog);
  assert.deepEqual((await validateFoldManifest(db,manifestFor(beforeSequencesCatalog,beforeSequences,beforeSequencesHash,now))).inputCatalog,beforeSequencesCatalog);
  assert.deepEqual(preQuoteCatalog(installed),beforeQuoteSchema,'Quote migration keeps every preceding archive field and schema object');
  assert.deepEqual((await validateFoldManifest(db,manifestFor(beforeQuoteSchema,beforeQuotes,await foldSchemaHash(beforeQuoteSchema),now))).inputCatalog,beforeQuoteSchema);
  assert.ok(!installed.some(table=>table.name==='company_contact_owner_review_clocks'));
  assert.deepEqual((await validateFoldManifest(db,priorRuleManifest)).inputCatalog,beforeRuleReviewCatalog);
  assert.deepEqual(preFormSubmissionNotificationCatalog(installed),beforeFormNoticeCatalog,'A notification-only migration preserves the preceding archive schema exactly');
  assert.deepEqual((await validateFoldManifest(db,manifestFor(beforeFormNoticeCatalog,beforeFormNotice,beforeFormNoticeHash,now))).inputCatalog,beforeFormNoticeCatalog);
  assert.deepEqual((await validateFoldManifest(db,manifestFor(preDirect,currentRows,await foldSchemaHash(preDirect),now))).inputCatalog,preDirect,'An archive before direct-person suppression still restores when only its notification trigger inventory differs');
  const preLibrary=preLibraryCatalog(preSlackCatalog(preReportShareCatalog(preDashboardCatalog(preOwnershipCatalog(preFormAssignmentCatalog(preRecordMailCatalog(preCaptureMailRuleCatalog(preCallingCatalog(await foldInstalledCatalog(db))))))))));assert.deepEqual(preLibrary,precedingCatalog,'0049 retains exact columns, objects, triggers and views after stripping the library additions');assert.equal(await foldSchemaHash(preLibrary),precedingHash);
  const previous=preForecastCatalog(preOptOutCapabilityCatalog(preLibrary));assert.deepEqual(previous,catalog,'pre-forecast generation retains the exact released columns, objects, triggers and views');assert.equal(await foldSchemaHash(previous),schemaHash);
  assert.deepEqual((await validateFoldManifest(db,manifestFor(catalog,before,schemaHash,now))).inputCatalog,previous);
  assert.deepEqual((await validateFoldManifest(db,manifestFor(precedingCatalog,preceding,precedingHash,now))).inputCatalog,preLibrary);
  assert.deepEqual(await db.prepare('SELECT library_selection_json,merge_review_json FROM drafts WHERE id=?').bind(draft).first(),{library_selection_json:'{}',merge_review_json:null});
  assert.equal(await db.prepare('SELECT render_snapshot_json FROM outbound_messages WHERE id=?').bind(message).first('render_snapshot_json'),null);
  assert.equal(await db.prepare('SELECT count(*) n FROM message_library').first('n'),0);
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
  const upgraded=createApp({database:db,assets:{fetch:async()=>new Response(null,{status:404})}}),response=await upgraded.request(`https://orbit.test/api/v1/records/opportunity/${deal.id}`,{headers:{Cookie:session.cookie}});assert.equal(response.status,200);assert.equal((await response.json() as any).record.value_cents,734567);
  // Admit the actual preceding schema through the authenticated restore door.
  // The source is populated, so abort before loading into this same installation.
  const archiveHeaders={Cookie:session.cookie,Origin:'https://orbit.test','Content-Type':'application/json'},admission=await upgraded.request('https://orbit.test/api/v1/records/archive/imports',{method:'POST',headers:archiveHeaders,body:JSON.stringify({confirmed:true,manifest:manifestFor(beforeFormNoticeCatalog,beforeFormNotice,beforeFormNoticeHash,now)})});
  assert.equal(admission.status,201,await admission.clone().text());
  const importJob=await admission.json() as {id:string},aborted=await upgraded.request(`https://orbit.test/api/v1/records/archive/imports/${importJob.id}/abort`,{method:'POST',headers:archiveHeaders,body:'{}'});
  assert.equal(aborted.status,200,await aborted.clone().text());assert.equal((await aborted.json() as {state:string}).state,'aborted');
  for(const [kind,id]of [['contact',contact.id],['company',company.id]]) {
   const current=await upgraded.request(`https://orbit.test/api/v1/records/${kind}/${id}`,{headers:{Cookie:session.cookie}});assert.equal(current.status,200);assert.equal((await current.json() as any).ownership.ownerId,null);
   const reviewing=await upgraded.request('https://orbit.test/api/v1/records/ownership/review',{method:'POST',headers:{Cookie:session.cookie,Origin:'https://orbit.test','Content-Type':'application/json'},body:JSON.stringify({kind,ids:[id],ownerId:owner})});assert.equal(reviewing.status,200);const batch=await reviewing.json() as any;
   const applied=await upgraded.request(`https://orbit.test/api/v1/records/ownership/${batch.id}/apply`,{method:'POST',headers:{Cookie:session.cookie,Origin:'https://orbit.test','Content-Type':'application/json'},body:'{}'});assert.equal(applied.status,200);assert.equal((await applied.json() as any).items.filter((item:any)=>item.applied).length,1);
  }
  return{released:{tables:before.length,rows:before.reduce((sum,table)=>sum+table.rows.length,0)},preceding:{tables:preceding.length,rows:preceding.reduce((sum,table)=>sum+table.rows.length,0)},foreignKeyViolations:0};
 }finally{await target.dispose();}
}
