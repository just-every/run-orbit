import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {readArchiveTables,type ArchiveRow} from '../../scripts/archive-tables';
import {csvFile,leaveFiles} from '../../scripts/leave-files';
import {parseCsv} from '../../src/core/shared/csv';

const at='2027-02-10T09:30:00.000Z';
const tables:Record<string,ArchiveRow[]>={
 workspace_settings:[{id:'workspace',currency:'EUR'}],
 operators:[{id:'o1',display_name:'Ana Reis',email:'ana@example.com',status:'active'}],
 pipelines:[{id:'p1',name:'Sales pipeline'}],pipeline_stages:[{id:'s1',name:'Proposal'}],pipeline_stage_rules:[{stage_id:'s1',pipeline_id:'p1'}],
 companies:[{id:'c1',name:'Küche & Co',primary_domain:'kueche.example.com',created_at:at,custom_fields_json:JSON.stringify({Country:'Germany',vat:'DE1',import_source:JSON.stringify({sourceId:'z_1'})})}],
 contacts:[{id:'k1',company_id:'c1',name:'Frida Sommer',email:'frida@kueche.example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:JSON.stringify({import_source:JSON.stringify({sourceId:'z_10',mailStop:'unknown'})})},
  {id:'k2',company_id:null,name:'Gill Hartley',email:'gill@example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:JSON.stringify({import_source:JSON.stringify({sourceId:'z_11',mailStop:'asked'})})},
  {id:'k3',company_id:null,name:'Orla Twomey',email:'orla@example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:JSON.stringify({import_source:JSON.stringify({sourceId:'z_12',mailStop:'unknown'})})},
  {id:'k4',company_id:null,name:'Tom Reed',email:'tom@example.com',phone:null,job_title:null,contactability:'do_not_contact',created_at:at,custom_fields_json:'{}'}],
 opportunities:[{id:'d1',title:'Copper range',lifecycle:'won',stage_id:'s1',owner_id:'o1',company_id:'c1',value_cents:1482009,expected_close_at:null,closed_at:at,close_reason:'Order confirmed',created_at:at,custom_fields_json:JSON.stringify({'Original value':'GBP 12480.00'})}],
 opportunity_contacts:[{opportunity_id:'d1',contact_id:'k1',is_primary:1}],
 record_ownership:[{record_type:'company',record_id:'c1',owner_id:'o1'}],
 record_mail_outbound_messages:[{id:'m1',opportunity_id:'d1',contact_id:'k1',recipient_email:'frida@kueche.example.com',subject:'Your order',body:'Hello,\n"yes"',state:'accepted',first_attempt_at:at},
  {id:'m2',opportunity_id:'d1',contact_id:'k1',recipient_email:'frida@kueche.example.com',subject:'Later',body:'Not gone',state:'cancelled',first_attempt_at:null}],
 signals:[{id:'g1',type:'email.replied',subject:'Re: Your order',occurred_at:at,payload_json:JSON.stringify({email:'frida@kueche.example.com',data:{body:'No more emails, please.'}})}],
 signal_links:[{signal_id:'g1',record_type:'contact',record_id:'k1'},{signal_id:'g1',record_type:'opportunity',record_id:'d1'}],
 timeline_entries:[{id:'e1',kind:'import.note',occurred_at:at,actor_id:'orbit:csv:Old CRM',payload_json:JSON.stringify({text:'Phone only',importSource:{owner:'Old Seller'}})},{id:'e2',kind:'import.email',occurred_at:at,actor_id:null,payload_json:JSON.stringify({subject:'Old mail',direction:'received',text:''})},
  {id:'e3',kind:'contactability.stopped',occurred_at:at,actor_id:'o1',payload_json:'{}'}],
 record_custom_fields:[{kind:'company',field_key:'vat',label:'VAT number'}],entry_privacy:[{source:'entry',entry_id:'e1'}],
 unlinked_replies:[{id:'u1',sender:'new@example.com',subject:'Hello',body:'Who are you?',occurred_at:at,opportunity_id:null}],
 timeline_entry_records:[{timeline_entry_id:'e1',record_type:'company',record_id:'c1'},{timeline_entry_id:'e2',record_type:'contact',record_id:'k1'},{timeline_entry_id:'e3',record_type:'contact',record_id:'k1'}],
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

test('A company can take everything it needs out of an export into CSV files',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'orbit-leave-')),open=async(content:string)=>{const path=join(folder,'export');await writeFile(path,content);return readArchiveTables(path);};
 try{
  for(const archive of [local(),hosted()]){
   const files=Object.fromEntries(Object.entries(leaveFiles(await open(archive))).map(([name,rows])=>[name,table(csvFile(rows))]));
   assert.deepEqual([files.companies[0].old_id,files.companies[0].name,files.companies[0].owner,files.companies[0]['Field: Country']],['z_1','Küche & Co','ana@example.com','Germany']);
   assert.deepEqual(files.contacts.map(person=>[person.may_email,person.why_not]),[['no',`Stopped in Orbit on ${at}.`],['no','The file said they asked for no email.'],['no','The file did not say whether they agreed to email.'],['no','Not recorded.']],'An opt-out is told from a permission nobody asked about');
   const [deal]=files.deals;
   assert.deepEqual([deal.status,deal.amount,deal.currency,deal['Field: Original value'],deal.contact_ids,deal.stage,deal.pipeline,deal.expected_close],['won','14820.09','EUR','GBP 12480.00','k1','Proposal','Sales pipeline','']);
   assert.equal(files.companies[0]['Field: VAT number'],'DE1');
   assert.deepEqual([files.notes[0].text,files.notes[0].written_by,files.notes[0].company_ids,files.notes[0].private],['Phone only','Old Seller','c1','yes']);
   assert.deepEqual(files.emails.map(mail=>[mail.direction,mail.state,mail.occurred_at,mail.text]),[
    ['sent','accepted',at,'Hello,\n"yes"'],['sent','cancelled','','Not gone'],['received','recorded',at,'No more emails, please.'],['received','not matched',at,'Who are you?'],['received','imported',at,'']],'A letter that never left says so and has no time');
   assert.equal(files.emails[2].deal_ids,'d1');
  }
  assert.equal(csvFile([{a:'=HYPERLINK("x")',b:'+351 210 000 000',c:'-12.50',d:'+cmd|x'}]),'\uFEFFa,b,c,d\r\n"\'=HYPERLINK(""x"")",+351 210 000 000,-12.50,\'+cmd|x\r\n','Text runs as no formula; numbers stay whole');
  await assert.rejects(open(local(lines=>lines.slice(0,-1))),/incomplete/);
  await assert.rejects(open(local(lines=>lines.map(line=>line.kind==='part'&&line.items.length>1?{...line,items:line.items.slice(1)}:line))),/Export again/);
  await assert.rejects(open(hosted().replace('No more emails, please.','Yes, more emails.')),/checksum/);
 }finally{await rm(folder,{recursive:true,force:true});}
});
