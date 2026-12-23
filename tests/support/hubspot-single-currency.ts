import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readHubSpotExport} from '../../scripts/hubspot-export';
import {moveReceipt, prepareMove} from '../../scripts/move-hubspot';
import {broughtMail} from '../../src/core/features/agent-door/contact-refusal';
import {nativeId} from '../../src/core/features/imports/source';
import {launchFixture} from './launch-fixture';
import {json} from './crm-import-flow';

/** The export an ordinary one-currency account gets: no Deal Status or Currency column, a hotel entered twice,
 * a person with two employers, a promise kept in the firm's own property, a form nobody answered, sent mail and a visit still to come. */
export async function hubSpotSingleCurrency(){
 const dir = await mkdtemp(join(tmpdir(),'hubspot-one-currency-')), f = await launchFixture();
 try {
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  const settings = await json(await f.request('settings')), stage = settings.stages.find((stage:{id:string})=>stage.id===f.stage);
  const activity = (id:string,properties:object,deals=['20']) => ({id,archived:false,createdAt:'2026-10-20',updatedAt:'2026-10-20',properties,
   associations:{contacts:{results:[{id:'10',type:'c'}]},companies:{results:[{id:'2',type:'c'}]},deals:{results:deals.map(id=>({id,type:'d'}))}}});
  const visit = new Date(Date.now()+3*86_400_000).toISOString();
  // Nora's form was answered by a later email, the quiet person's never was, and Ana's is too old to be open.
  const daysAgo = (days:number) => new Date(Date.now()-days*86_400_000).toISOString(), form = (days:number) => `,Quote request,${daysAgo(days).slice(0,16).replace('T',' ')}`;
  const empty = Array.from({length:120},(_,index)=>`Unused property ${index}`), files = {
   'companies.csv':'Record ID,Company name,Company Domain Name,City\n1,Hotel Sol,sol.example.test,\n2,HOTEL SOL,www.sol.example.test,Málaga\n3,,luna.example.test,',
   'contacts.csv':[`Record ID,Email,Unsubscribed from all email,Email hard bounce reason,Email address quarantined,Promised no contact,Currently in sequence,Last sequence enrolled date,Associated Company IDs,Primary Associated Company ID,Recent Conversion,Recent Conversion Date,${empty.join(',')}`,
    `10,ana@example.test,,,,,true,2026-10-20 08:00,2;3,2${form(45)}`,'11,leave@example.test,,,,Yes,true,2026-10-20 08:00,1,1,,',`12,quiet@example.test,,,,,,,1,1${form(3)}`,`13,nora@example.test,,,,,,,1,1${form(9)}`].map((row,index)=>index ? row+','.repeat(120) : row).join('\n'),
   'deals.csv':'Record ID,Deal name,Deal stage,Amount,Close date,Create date,Is Closed Won,Is closed lost,Associated Company IDs,Associated Contact IDs\n20,Open one,Visita,100.50,,2026-09-12 10:15,false,false,2,10\n21,Won one,Visita,200,2026-10-01 10:00,2026-09-12 10:15,true,false,1,10\n22,Lost one,Visita,300,2026-10-01 10:00,2026-09-12 10:15,false,true,1,11\n23,No price,Visita,,,2026-09-12 10:15,false,false,1,12',
   'optins.csv':'Record ID,Email\n10,ana@example.test\n11,leave@example.test',
   'emails.json':JSON.stringify({results:[activity('30',{hs_timestamp:'2026-10-20T09:00:00Z',hs_email_direction:'EMAIL',hs_email_status:'SENT',hs_email_subject:'Your quote',hs_email_text:'Here it is.'},['20','99']),
    activity('31',{hs_timestamp:'2027-10-20T09:00:00Z',hs_email_direction:'EMAIL',hs_email_status:'SCHEDULED',hs_email_subject:'Still here?'}),
    activity('32',{hs_timestamp:'2026-10-22T09:00:00Z',hs_email_direction:'EMAIL',hs_email_status:'BOUNCED',hs_email_subject:'Second try'}),
    {...activity('33',{hs_timestamp:daysAgo(8),hs_email_direction:'EMAIL',hs_email_status:'SENT',hs_email_subject:'About your request',hs_email_text:'Gladly.'}),associations:{contacts:{results:[{id:'13',type:'c'}]}}}]}),
   'notes.json':JSON.stringify({results:[activity('40',{hs_timestamp:'2026-10-20T09:00:00Z',hs_note_body:'<div><p>Never on a Monday.</p><p>Budget &lt; 2.000 &euro;</p></div>'})]}),
   'meetings.json':JSON.stringify({results:[activity('50',{hs_timestamp:visit,hs_meeting_start_time:visit,hs_meeting_title:'Site visit'})]}),
  };
  const config = {account:'One currency',files:{company:'companies.csv',contact:'contacts.csv',deal:'deals.csv'},activities:{email:['emails.json'],note:['notes.json'],meeting:['meetings.json']},
   stages:{Visita:{pipeline:stage.pipeline_name,stage:stage.name}},subscriptions:{optedIn:'optins.csv',type:'News',stopColumns:['Promised no contact']}};
  for(const [file,text] of Object.entries(files)) await writeFile(join(dir,file),text);
  const read = async (more:object) => {await writeFile(join(dir,'manifest.json'),JSON.stringify({...config,...more})); return readHubSpotExport(join(dir,'manifest.json'));};
  await assert.rejects(read({}),/"currency": "EUR"/);
  const undecided = await read({currency:'USD'});
  assert.deepEqual(undecided.sharedDomains.map(group=>group.companies.map(company=>company.id)),[['1','2']]);
  const before = await moveReceipt(f.request,undecided,await prepareMove(f.request,undecided,false));
  assert.deepEqual(before.reportedNotCarried.filter(row=>row.kind==='deal').map(row=>row.id).sort(),['20','21','22','23'],'nothing is merged without being told');
  assert.ok(before.reportedNotCarried.some(row=>row.kind==='contact'&&/in the companies file but was not carried/.test(row.reason)));

  const source = await read({currency:'USD',mergeCompanies:{2:'1'},dealsWithoutAmount:'zero'});
  const receipt = await moveReceipt(f.request,source,await prepareMove(f.request,source,false),true);
  const id = (kind:string,source:string) => nativeId('orbit:hubspot:One currency',kind,source);
  assert.deepEqual(receipt.reportedNotCarried.filter(row=>row.kind!=='subscription').map(row=>`${row.kind} ${row.id}`).sort(),['company 2','email 31']);
  // The email names a deal that is not in the export. It stays with the person, or they would look never written to.
  assert.ok(receipt.warnings.some(row=>row.kind==='email'&&row.id==='30'&&/Kept without one of its links/.test(row.reason)));
  // One email arrived and one bounced; the person promised no contact is named with the reason.
  assert.deepEqual(receipt.atTheSwitch.midSequence.map(row=>[row.orbitContact,row.emailsSent,row.lastSubject,row.leaveAlone]),
   [[id('contact','10'),1,'Your quote',null],[id('contact','11'),0,null,'Promised no contact']]);
  // A form nobody answered is named, so that no enquiry is lost with the old system.
  assert.deepEqual(receipt.atTheSwitch.unansweredForms.map(row=>[row.orbitContact,row.form,row.leaveAlone]),[[id('contact','12'),'Quote request','No opt-in recorded for News']]);
  assert.deepEqual([receipt.deals,before.deals],[{won:{deals:1,amount:'200.00',currency:'USD',withoutAmount:0},open:{deals:2,amount:'100.50',currency:'USD',withoutAmount:1},lost:{deals:1,amount:'300.00',currency:'USD',withoutAmount:0}},{}]);
  const deals = (await f.db.prepare("SELECT title,lifecycle,value_cents,company_id FROM opportunities WHERE title IN('Open one','Won one','Lost one','No price') ORDER BY title DESC").all()).results;
  assert.deepEqual(deals,[['Won one','won',20000],['Open one','open',10050],['No price','open',0],['Lost one','lost',30000]]
   .map(([title,lifecycle,value_cents])=>({title,lifecycle,value_cents,company_id:id('company','1')})));
  assert.equal(await f.db.prepare('SELECT company_id FROM contacts WHERE id=?').bind(id('contact','10')).first('company_id'),id('company','1'));
  assert.deepEqual([...(await f.db.prepare("SELECT email,contactability,json_extract(custom_fields_json,'$.\"HubSpot email stop\"') AS why FROM contacts WHERE email IN('ana@example.test','leave@example.test','quiet@example.test') ORDER BY email").all()).results],[
   {email:'ana@example.test',contactability:'contactable',why:null},{email:'leave@example.test',contactability:'do_not_contact',why:'Promised no contact'},
   {email:'quiet@example.test',contactability:'do_not_contact',why:'No opt-in recorded for News'}]);
  const task = await f.db.prepare('SELECT title,due_at,task_type,status FROM sales_tasks WHERE id=?').bind(id('task','meeting-50')).first();
  assert.deepEqual(task,{title:'Site visit',due_at:visit,task_type:'meeting',status:'open'});
  assert.equal(JSON.parse((await f.db.prepare('SELECT payload_json FROM timeline_entries WHERE id=?').bind(id('note','40')).first<string>('payload_json'))!).text,'Never on a Monday.\nBudget < 2.000 €');
  // Orbit lists a bounced email as sent, so its own text says that it never arrived.
  assert.match(JSON.parse((await f.db.prepare('SELECT payload_json FROM timeline_entries WHERE id=?').bind(id('email','32')).first<string>('payload_json'))!).text,/this email bounced/);
  // Whoever has mail in the history is not a new prospect, until they write again after it.
  const known = (contact:string,since?:string) => f.db.prepare(`SELECT ${broughtMail("'none'",'?1',since?'?2':undefined)} AS known`).bind(id('contact',contact),...since?[since]:[]).first('known');
  assert.deepEqual([await known('10'),await known('10','2026-10-20T08:00:00.000Z'),await known('10','2026-10-23T08:00:00.000Z'),await known('12')],[1,1,0,0]);
 } finally {await f.dispose(); await rm(dir,{recursive:true,force:true});}
}
