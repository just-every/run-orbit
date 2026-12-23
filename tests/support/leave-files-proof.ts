import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readArchiveTables,type ArchiveRow} from '../../scripts/archive-tables';
import {csvFile,leaveFiles} from '../../scripts/leave-files';
import {parseCsv} from '../../src/core/shared/csv';

const at='2027-02-10T09:30:00.000Z',local10='2027-02-10T09:30:00+00:00';
// Orbit keeps a stop under a token. This one is for somebody who wrote in and is no contact; the last is for an address the export does not hold.
const context={context_id:'a'.repeat(32),matching_key:'b'.repeat(64)},token=(email:string)=>`${context.context_id}:${createHmac('sha256',Buffer.from(context.matching_key,'hex')).update(`orbit-mail-suppression-v1:${email}`).digest('hex')}`;
const audit=(id:string,action:string,entity_type:string,entity_id:string,details:object,occurred_at=at)=>({id,action,entity_type,entity_id,actor_id:'o1',occurred_at,details_json:JSON.stringify(details)});
const tables:Record<string,ArchiveRow[]>={
 workspace_settings:[{id:'workspace',name:'Alta Cocina',currency:'EUR',timezone:'Europe/Lisbon'}],
 privacy_matching_contexts:[context],
 audit_entries:[audit('a1','contact.suppressed','mailbox',token('new@example.com'),{at,said_to:'Ana Reis',asked:true}),
  // Written when the list was read out: it says when and where, and the reason stays the import's own.
  audit('a6','contact.suppressed','mailbox',token('gill@example.com'),{at,said_to:'Orbit, an imported list'}),audit('a2','contact.suppressed','mailbox',`${context.context_id}:${'c'.repeat(64)}`,{}),
  audit('a3','marketing.consent-recorded','contact','k1',{}),audit('a4','marketing.consent-withdrawn','contact','k1',{},'2027-02-11T09:30:00.000Z'),audit('a5','marketing.consent-recorded','contact','k2',{})],
 marketing_form_submissions:[{id:'f1',form_id:'form',contact_id:'k1',signal_id:'g3',values_json:JSON.stringify({message:'How much for twelve?'}),created_at:at}],
 signal_sources:[{id:'src',name:'Payments'}],settings_nobody_reads:[{id:'x'},{id:'y'}],
 sales_tasks:[{id:'t1',title:'Send the papers',status:'completed',due_at:'2027-04-02T17:00:00.000Z',company_id:null,contact_id:null,opportunity_id:'d1',owner_id:'o1',created_at:at}],
 operators:[{id:'o1',display_name:'Ana Reis',email:'ana@example.com',status:'active'}],
 pipelines:[{id:'p1',name:'Sales pipeline'}],pipeline_stages:[{id:'s1',name:'Proposal'}],pipeline_stage_rules:[{stage_id:'s1',pipeline_id:'p1'}],
 companies:[{id:'c1',name:'Küche & Co',primary_domain:'kueche.example.com',created_at:at,custom_fields_json:JSON.stringify({Country:'Germany',vat:'DE1',import_source:JSON.stringify({sourceId:'z_1'})})}],
 contacts:[{id:'k1',company_id:'c1',name:'Frida Sommer',email:'frida@kueche.example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:JSON.stringify({import_source:JSON.stringify({sourceId:'z_10',mailStop:'unknown'})})},
  {id:'k2',company_id:null,name:'Gill Hartley',email:'gill@example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:JSON.stringify({import_source:JSON.stringify({sourceId:'z_11',mailStop:'asked'})})},
  {id:'k3',company_id:null,name:'Orla Twomey',email:'orla@example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:JSON.stringify({import_source:JSON.stringify({sourceId:'z_12',mailStop:'unknown'})})},
  {id:'k4',company_id:null,name:'Tom Reed',email:'tom@example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:'{}'}],
 opportunities:[{id:'d1',title:'Copper range',lifecycle:'won',stage_id:'s1',owner_id:'o1',company_id:'c1',value_cents:1482009,expected_close_at:'2027-03-30T23:00:00.000Z',closed_at:at,close_reason:'Order confirmed',created_at:at,
  custom_fields_json:JSON.stringify({'Original value':'GBP 12480.00',import_source:JSON.stringify({sourceId:'z_20',owner:'Old Seller',stage:'Lost to Competition',description:'50% deposit'})})},
  {id:'d2',title:'No price yet',lifecycle:'open',stage_id:'s1',owner_id:null,company_id:null,value_cents:0,expected_close_at:null,closed_at:null,close_reason:null,created_at:at,custom_fields_json:'{}'}],
 opportunity_contacts:[{opportunity_id:'d1',contact_id:'k1',is_primary:1}],
 record_ownership:[{record_type:'company',record_id:'c1',owner_id:'o1'}],
 record_mail_outbound_messages:[{id:'m1',opportunity_id:'d1',contact_id:'k1',recipient_email:'frida@kueche.example.com',subject:'Your order',body:'Hello,\n"yes"',state:'accepted',first_attempt_at:at},
  {id:'m2',opportunity_id:'d1',contact_id:'k1',recipient_email:'frida@kueche.example.com',subject:'Later',body:'Not gone',state:'cancelled',first_attempt_at:null}],
 signals:[{id:'g1',source_id:null,type:'email.replied',subject:'Re: Your order',occurred_at:at,payload_json:JSON.stringify({email:'frida@kueche.example.com',data:{body:'No more emails, please.'}})},
  {id:'g2',source_id:null,type:'orbit-payments:recorded',subject:'Paid',occurred_at:at,payload_json:JSON.stringify({payment:{source:'Bank',reference:'R-1',amount_minor:5000,currency:'JPY',bill:'INV-7',paid_at:at}})},
  {id:'g3',source_id:null,type:'form.submitted',subject:'Quote request',occurred_at:at,payload_json:'{}'},
  {id:'g4',source_id:'src',type:'payment.refunded',subject:'Refund',occurred_at:at,payload_json:JSON.stringify({data:{payment:{id:'re_1',offerId:'of_1',amountMinor:1250,currency:'EUR'}}})},
  ...['payment.received','email.replied'].map((type,index)=>({id:`test${index}`,source_id:'src',type,subject:'Connection test',occurred_at:at,payload_json:JSON.stringify({email:'test@example.com',data:{test:true,body:'Test',payment:{id:'test_1',amountMinor:99900,currency:'EUR'}}})}))],
 signal_links:[{signal_id:'g1',record_type:'contact',record_id:'k1'},{signal_id:'g1',record_type:'opportunity',record_id:'d1'}],
 timeline_entries:[{id:'e1',kind:'import.note',occurred_at:at,actor_id:'orbit:csv:Old CRM',payload_json:JSON.stringify({text:'Phone only',importSource:{owner:'Old Seller'}})},{id:'e2',kind:'import.email',occurred_at:at,actor_id:null,payload_json:JSON.stringify({subject:'Old mail',direction:'received',text:''})},
  {id:'e3',kind:'contactability.stopped',occurred_at:at,actor_id:'o1',payload_json:'{}'},
  {id:'e4',kind:'task.created',occurred_at:at,actor_id:null,payload_json:JSON.stringify({taskId:'t1',importSource:{sourceId:'z_40'}})},{id:'e5',kind:'task.completed',occurred_at:'2027-04-01T09:00:00.000Z',actor_id:'o1',payload_json:JSON.stringify({taskId:'t1'})}],
 record_custom_fields:[{kind:'company',field_key:'vat',label:'VAT number'}],entry_privacy:[{source:'entry',entry_id:'e1'}],
 unlinked_replies:[{id:'u1',sender:'new@example.com',subject:'Hello',body:'Who are you?',occurred_at:at,opportunity_id:null}],
 timeline_entry_records:[{timeline_entry_id:'e1',record_type:'company',record_id:'c1'},{timeline_entry_id:'e2',record_type:'contact',record_id:'k1'},{timeline_entry_id:'e3',record_type:'contact',record_id:'k1'},{timeline_entry_id:'e4',record_type:'contact',record_id:'k1'},{timeline_entry_id:'e4',record_type:'opportunity',record_id:'d1'}],
};
const local=(change:(lines:any[])=>any[]=lines=>lines)=>{
 const parts=Object.entries(tables).map(([table,rows],index)=>({kind:'part',index,items:rows.map((row,at)=>({kind:'row',index:at,table,row}))}));
 return change([{version:2,tables:Object.entries(tables).map(([name,rows])=>({name,count:rows.length}))},...parts,{kind:'closing',partCount:parts.length}]).map(line=>JSON.stringify(line)).join('\n')+'\n';
};
const hosted=()=>{
 const parts=Object.entries(tables).map(([table,rows],index)=>{const records=rows.map((row,at)=>({table,index:at,row}));return {index,sha256:createHash('sha256').update(JSON.stringify(records)).digest('hex'),records};});
 const manifest={format:'orbit-export',version:3,exportedAt:at,parts:parts.length,rows:Object.values(tables).flat().length,tables:Object.entries(tables).map(([name,rows])=>({name,rows:rows.length,columns:Object.keys(rows[0])}))};
 return `{"format":"orbit-export","version":3,"manifest":${JSON.stringify(manifest)},"parts":[\n${parts.map((part,index)=>(index?',':'')+JSON.stringify(part)).join('\n')}\n]}\n`;
};
const table=(csv:string)=>{assert.ok(csv.startsWith('\uFEFF'));const [headers,...rows]=parseCsv(csv.slice(1));return rows.map(row=>Object.fromEntries(headers.map((header,index)=>[header,row[index]])));};

/** A company can take everything it needs out of an export into CSV files. */
export async function leaveFilesProof(){
 const folder=await mkdtemp(join(tmpdir(),'orbit-leave-')),open=async(content:string)=>{const path=join(folder,'export');await writeFile(path,content);return readArchiveTables(path);};
 try{
  for(const archive of [local(),hosted()]){
   const {files:written,counts}=await leaveFiles(await open(archive)),files=Object.fromEntries(Object.entries(written).map(([name,rows])=>[name,table(csvFile(rows))]));
   assert.deepEqual([files.companies[0].old_id,files.companies[0].name,files.companies[0].owner,files.companies[0]['Field: Country']],['z_1','Küche & Co','ana@example.com','Germany']);
   assert.deepEqual(files.contacts.map(person=>[person.may_email,person.why_not]),[['no',`Stopped in Orbit on ${local10}.`],['no','The file said they asked for no email.'],['no','The file did not say whether they agreed to email.'],['no','Not recorded.']],'An opt-out is told from a permission nobody asked about');
   const [deal]=files.deals;
   assert.deepEqual([deal.status,deal.amount,deal.currency,deal['Field: Original value'],deal.contact_ids,deal.stage,deal.pipeline,deal.expected_close],['won','14820.09','EUR','GBP 12480.00','k1','Proposal','Sales pipeline','2027-03-31T00:00:00+01:00'],'A date is the day the company meant');
   assert.deepEqual([deal.old_id,deal.old_owner,deal.old_stage,deal.description],['z_20','Old Seller','Lost to Competition','50% deposit']);
   assert.deepEqual(files.tasks.map(task=>[task.old_id,task.finished_at,task.contact_ids,task.deal_ids]),[['z_40','2027-04-01T10:00:00+01:00','k1','d1']]);
   assert.equal(files.companies[0]['Field: VAT number'],'DE1');
   assert.deepEqual([files.notes[0].text,files.notes[0].written_by,files.notes[0].company_ids,files.notes[0].private],['Phone only','Old Seller','c1','yes']);
   assert.deepEqual(files.emails.map(mail=>[mail.direction,mail.state,mail.occurred_at,mail.text]),[
    ['sent','accepted',local10,'Hello,\n"yes"'],['sent','cancelled','','Not gone'],['received','recorded',local10,'No more emails, please.'],['received','not matched',local10,'Who are you?'],['received','imported',local10,'']],'A letter that never left says so and has no time');
   assert.equal(files.emails[2].deal_ids,'d1');
   assert.deepEqual(files.contacts.map(person=>person.newsletter),['refused','agreed','',''],'The newest word on a newsletter counts');
   assert.equal(files.deals[1].amount,'','A price nobody entered is unknown, not nothing');
   assert.deepEqual(files.payments.map(({kind,amount,currency,source,reference,bill})=>[kind,amount,currency,source,reference,bill]),[['payment','5000','JPY','Bank','R-1','INV-7'],['refund','12.50','EUR','Payments','re_1','of_1']]);
   assert.deepEqual(files['form-answers'].map(row=>[row.form,row.contact_ids,row['Answer: message']]),[['Quote request','k1','How much for twelve?']]);
   assert.equal(files.stops.length,5);
   assert.deepEqual(files.stops.find(row=>row.email==='new@example.com'),{email:'new@example.com',contact_id:'',name:'',since:local10,why:'They asked for no more email.',asked_at:local10,told:'Ana Reis'},'Somebody who is no contact and asked to be left alone is named');
   assert.deepEqual(files.stops.filter(row=>['gill@example.com','orla@example.com'].includes(row.email)).map(({email,why,asked_at,told})=>[email,why,asked_at,told]),[['gill@example.com','The file said they asked for no email.',local10,'Orbit, an imported list'],['orla@example.com','The file did not say whether they agreed to email.','','']]);
   assert.deepEqual(counts.deals,{won:{deals:1,amount:'14820.09',withoutAmount:0},open:{deals:1,amount:'0.00',withoutAmount:1}});
   assert.deepEqual([counts.emails,counts.notToBeWrittenTo,counts.notInTheFiles],[{sent:1,received:3,neverSent:1},{addresses:5,peopleWithoutAddress:0,stopsWithoutKnownAddress:1},{settings_nobody_reads:2,'signals: connection test':2}],'What the files leave behind is counted, and a connection test is neither money nor mail');
  }
  assert.equal(csvFile([{a:'=HYPERLINK("x")',b:'+351 210 000 000',c:'-12.50',d:'+cmd|x'}]),'\uFEFFa,b,c,d\r\n"\'=HYPERLINK(""x"")",+351 210 000 000,-12.50,\'+cmd|x\r\n','Text runs as no formula; numbers stay whole');
  await assert.rejects(open(local(lines=>lines.slice(0,-1))),/incomplete/);
  await assert.rejects(open(local(lines=>lines.map(line=>line.kind==='part'&&line.items.length>1?{...line,items:line.items.slice(1)}:line))),/Export again/);
  await assert.rejects(open(hosted().replace('No more emails, please.','Yes, more emails.')),/checksum/);
 }finally{await rm(folder,{recursive:true,force:true});}
}
