import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {importCopies} from '../support/crm-import-privacy';
import {launchFixture} from '../support/launch-fixture';
import {suppressionHashes,suppressionPredicate} from '../../src/core/features/records/suppression';
import {addNew,change,export1,grow,secondLoading} from '../support/second-loading-proof';

/** A second loading with one new opt-out completes and leaves earlier stops as they are. */
async function oneNewStop(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  const one=await kit.load(export1());assert.equal((await one.apply())!.state,'completed');
  const letter=await f.message(await kit.idOf('contacts','name','Anke Brandt'),await kit.idOf('opportunities','title','Spring order'));
  const files=export1();addNew(files);
  change(files,'Contacts.csv','p9','Email Opt Out','true');
  files['Stops.csv']=['Email,Reason','anke@kettle.example.com,Opted out'];
  const two=await kit.load(files,value=>value.files.unshift({kind:'suppression',path:'Stops.csv',mapping:{email:'Email',reason:'Reason'}}));
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual(await kit.people(),[
   'Anke Brandt|anke@kettle.example.com|do_not_contact|1','Cleo Dunn|cleo@thames.example.com|contactable|0','Dora Ek|dora@thames.example.com|contactable|0',
   'Jonas Voss|jonas@kettle.example.com|do_not_contact|0','Nora New|nora@new.example.com|do_not_contact|0']);
  assert.equal(await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(letter.id).first('state'),'cancelled');
  // The same stop list with one address more.
  files['Stops.csv'].push('cleo@thames.example.com,Opted out');
  const three=await kit.load(files,value=>value.files.unshift({kind:'suppression',path:'Stops.csv',mapping:{email:'Email',reason:'Reason'}}));
  assert.equal((await three.apply())!.state,'completed');
  assert.deepEqual((await kit.people()).slice(0,2),['Anke Brandt|anke@kettle.example.com|do_not_contact|1','Cleo Dunn|cleo@thames.example.com|do_not_contact|1']);
  assert.equal((await three.undo()).state,'undone');
  assert.deepEqual((await kit.people()).slice(0,4).map(row=>row.split('|')[2]),['do_not_contact','do_not_contact','contactable','do_not_contact'],'Undo keeps the stop that import brought');
 }finally{await kit.done();await f.dispose();}
}

/** One row with an address that is not valid is listed and the others load. */
async function unreadableRow(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  const files=export1();change(files,'Contacts.csv','p2','Email','jonas at kettle');
  const one=await kit.load(files);
  assert.deepEqual((one.review as any).rows.filter((row:any)=>row.status==='rejected').map((row:any)=>row.reason),['Email is invalid; provide one address per row.']);
  assert.equal((await one.apply())!.state,'completed');
  assert.deepEqual((await kit.people()).map(row=>row.split('|')[0]),['Anke Brandt','Cleo Dunn','Dora Ek']);
  // Somebody typed a person in twice since. Neither row can be read, and the new deal still finds the person Orbit has.
  files['Contacts.csv'].push('p8,Ana,Anke,Twin,c1,anke@kettle.example.com,8,false');files['Deals.csv'].push('d9,Ana,New deal,c1,p1,9000,Proposal,2099-09-01');
  const two=await kit.load(files);
  assert.equal((two.review as any).rows.filter((row:any)=>row.status==='rejected').length,3);
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual(await kit.rows("SELECT c.name FROM opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id JOIN contacts c ON c.id=oc.contact_id WHERE o.title='New deal'"),['Anke Brandt']);
 }finally{await kit.done();await f.dispose();}
}

/** A new opt-out stops the person its row points to, also at another address. */
async function stopAtAnotherAddress(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  assert.equal((await (await kit.load(export1())).apply())!.state,'completed');
  await kit.edit('contact',await kit.idOf('contacts','name','Cleo Dunn'),{email:'cleo.dunn@thames.example.com'});
  await kit.edit('contact',await kit.idOf('contacts','name','Anke Brandt'),{email:null});
  const files=export1();
  for(const id of ['p1','p3','p4'])change(files,'Contacts.csv',id,'Email Opt Out','true');
  change(files,'Contacts.csv','p4','Email','dora.neu@thames.example.com');
  const two=await kit.load(files);
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual((await kit.people()).map(row=>row.split('|').slice(0,3).join('|')),[
   'Anke Brandt||do_not_contact','Cleo Dunn|cleo.dunn@thames.example.com|do_not_contact','Dora Ek|dora@thames.example.com|do_not_contact','Jonas Voss|jonas@kettle.example.com|do_not_contact']);
 }finally{await kit.done();await f.dispose();}
}

/** A list that names an earlier address stops the person who came in under it, and whoever has it now. */
async function stopAtEarlierAddress(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  assert.equal((await (await kit.load(export1())).apply())!.state,'completed');
  await kit.edit('contact',await kit.idOf('contacts','name','Cleo Dunn'),{email:'cleo.dunn@thames.example.com'});
  await kit.edit('contact',await kit.idOf('contacts','name','Dora Ek'),{email:'cleo@thames.example.com'});
  const load=()=>kit.load({'Stops.csv':['Email,Reason','cleo@thames.example.com,Opted out']},value=>{value.files=[{kind:'suppression',path:'Stops.csv',mapping:{email:'Email',reason:'Reason'}}];value.stages={} as any;});
  const list=await load();
  assert.match(list.report.stoppedInOrbit!,/^2 people in Orbit.*Cleo Dunn/);
  assert.equal((await list.apply())!.state,'completed');
  const people=['Anke Brandt|anke@kettle.example.com|contactable|0','Cleo Dunn|cleo.dunn@thames.example.com|do_not_contact|2','Dora Ek|cleo@thames.example.com|do_not_contact|2','Jonas Voss|jonas@kettle.example.com|do_not_contact|0'];
  assert.deepEqual(await kit.people(),people);
  // The same list once more leaves them as they are.
  assert.equal((await (await load()).apply())!.state,'completed');
  assert.deepEqual(await kit.people(),people);
 }finally{await kit.done();await f.dispose();}
}

/** A second loading brings new rows and lists every row that differs, without taking it over. */
async function newRowsAndDifferences(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  const one=await kit.load(export1());assert.equal((await one.apply())!.state,'completed');
  const summer=await kit.idOf('opportunities','title','Summer order');
  assert.ok((await f.request(`records/opportunity/${summer}/lifecycle`,'POST',{state:'won',reason:'Signed'})).ok);
  const files=export1();addNew(files);
  change(files,'Deals.csv','d1','Amount','1500');change(files,'Deals.csv','d1','Deal Owner','Ben');
  change(files,'Contacts.csv','p4','Phone','44');change(files,'Contacts.csv','p4','Contact Owner','Ben');
  change(files,'Accounts.csv','c1','Account Name','Kettle and Sons');
  change(files,'Tasks.csv','t1','Status','Completed');
  files['Deals.csv']=files['Deals.csv'].filter(line=>!line.startsWith('d3,'));
  const two=await kit.load(files);
  assert.deepEqual(two.report.counts,{
   company:{input:3,carried:2,notCarried:0,different:1},contact:{input:5,carried:4,notCarried:0,different:1},deal:{input:3,carried:1,notCarried:0,different:2},
   note:{input:2,carried:2,notCarried:0},task:{input:3,carried:2,notCarried:0,different:1}});
  assert.deepEqual(two.report.differentInOrbit!.rows,[
   'Company “Kettle House” (Accounts.csv row 2). Name: Orbit holds Kettle House, the file says Kettle and Sons.',
   'Person “Dora Ek” (Contacts.csv row 5). Phone: Orbit holds 4, the file says 44.',
   'Person “Dora Ek” (Contacts.csv row 5). Owner: Orbit holds Ana, the file says Ben.',
   'Deal “Spring order” (Deals.csv row 2). Amount: Orbit holds 1000.00 USD, the file says 1500.00 USD.',
   'Deal “Spring order” (Deals.csv row 2). Owner: Orbit holds Ana, the file says Ben.',
   'Deal “Summer order” (Deals.csv row 3). Status: Orbit holds won, the file says open.',
   'Task “Send papers” (Tasks.csv row 2). Status: Orbit holds open, the file says completed.',
  ]);
  assert.match(two.report.differentInOrbit!.meaning,/change it in Orbit/);
  assert.deepEqual(two.report.goneFromTheFiles,['1 deal from an earlier import is no longer in these files. Orbit keeps it: “Autumn order”.']);
  const review=JSON.stringify(await (await f.request(`imports/${two.review.id}`)).json());
  assert.match(review,/Amount, Owner/,'The saved review names the fields');
  assert.doesNotMatch(review,/1500\.00|"value_cents":150000\b/,'and keeps no copy of what they hold');

  const before=await kit.deals();
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual(await kit.deals(),['Autumn order|300000|won|Ana','New deal|900000|open|Ana','Spring order|100000|open|Ana','Summer order|200000|won|Ana']);
  assert.deepEqual(await kit.rows('SELECT name FROM companies ORDER BY name'),['Kettle House','New Firm','Thames Larder']);
  assert.deepEqual(await kit.rows('SELECT title,status FROM sales_tasks ORDER BY title'),['Call Cleo|open','New task|open','Send papers|open']);

  const three=await kit.load(files);
  assert.deepEqual(three.report.differentInOrbit!.rows,two.report.differentInOrbit!.rows,'A third loading says the same');
  assert.equal((await three.apply())!.state,'completed');
  await three.undo();
  const undone=await two.undo();assert.deepEqual([undone.state,undone.kept],['undone',[]]);
  assert.deepEqual(await kit.deals(),before,'Undo of the second loading takes only its own rows');

  const other=await kit.load(export1(),value=>{value.account='Zoho CRM 2';});
  assert.match(other.report.otherImport!,/^12 of these rows have the record IDs of rows already imported as “Zoho CRM”/);
  assert.equal(two.report.otherImport,undefined);
 }finally{await kit.done();await f.dispose();}
}
/** A second loading costs what its new rows cost, and either loading can be taken back. */
async function costAndUndo(t:TestContext){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  const steps=async(loading:Awaited<ReturnType<typeof kit.load>>)=>{let count=0;const started=Date.now();assert.equal((await loading.apply(()=>{count++;}))!.state,'completed');t.diagnostic(`${loading.review.rows.length} rows in ${count} steps, ${Date.now()-started} ms`);return count;};
  const one=await kit.load(grow(export1(),120)),first=await steps(one);
  const files=grow(export1(),120);addNew(files);change(files,'Contacts.csv','gp7','Email Opt Out','true');change(files,'Deals.csv','gd8','Amount','250');
  const two=await kit.load(files);
  assert.deepEqual(two.report.counts,{company:{input:123,carried:123,notCarried:0},contact:{input:125,carried:125,notCarried:0},deal:{input:124,carried:123,notCarried:0,different:1},note:{input:2,carried:2,notCarried:0},task:{input:3,carried:3,notCarried:0}});
  const before=await kit.deals(),second=await steps(two);
  assert.ok(second<=3&&second<first,`The second loading took ${second} steps, the first ${first}`);
  assert.equal(two.review.rows.filter(row=>row.status==='ready').length,5,'Only the new rows were there to import');
  assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='person7@firm7.example.com'").first('contactability'),'do_not_contact');

  // The same files once more: nothing to do, and it says so.
  const three=await kit.load(files);
  assert.deepEqual(three.report.counts,two.report.counts);assert.equal(three.report.stoppedInOrbit,undefined);
  assert.equal(three.review.rows.filter(row=>row.status==='ready').length,0);
  assert.ok(await steps(three)<=3);assert.equal((await kit.deals()).length,before.length+1);
  assert.deepEqual((await three.undo()).kept,[]);

  // The first loading goes, except for what the second one's new rows hang on.
  const planned=await kit.load(files);
  assert.equal((await one.undo()).state,'undone');
  assert.deepEqual(await kit.rows('SELECT title FROM opportunities ORDER BY title'),['New deal','Spring order']);
  // The second one stopped person 7, so she stays, and her firm with her.
  assert.deepEqual(await kit.rows("SELECT name FROM companies ORDER BY name"),['Firm 7','Kettle House','New Firm']);
  assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='person7@firm7.example.com'").first('contactability'),'do_not_contact');
  await assert.rejects(planned.apply(),/HTTP 409/,'A plan that counts on records which are gone since is not applied');
  assert.equal((await two.undo()).state,'undone');
  assert.deepEqual(await kit.rows("SELECT title FROM opportunities ORDER BY title"),['Spring order']);
 }finally{await kit.done();await f.dispose();}
}
/** A record erased in Orbit does not hold up the next loading. */
async function erasedRecord(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  assert.equal((await (await kit.load(export1())).apply())!.state,'completed');
  for(const name of ['Jonas Voss','Cleo Dunn'])assert.ok((await f.request(`records/contact/${await kit.idOf('contacts','name',name)}`,'DELETE',{confirmed:true})).ok);
  const cleo=await suppressionHashes(f.db,'cleo@thames.example.com'),stopped=()=>f.db.prepare(`SELECT ${suppressionPredicate(cleo)} AS found`).first('found');
  assert.equal(await stopped(),0);
  const files=export1();addNew(files);
  // The old system still has both: one opted out since, one is on its list. A row before them spans two lines.
  files['Contacts.csv'].splice(1,0,'p0,Ana,"Eva, the\nfirst",Lind,c1,eva@kettle.example.com,0,false');
  change(files,'Contacts.csv','p3','Email Opt Out','true');
  files['Tasks.csv'].push('t8,Ana,Whisper to him,2099-02-03,p2,,Not Started,High');
  files['Stops.csv']=['Email,Reason','jonas@kettle.example.com,Opted out','dora@thames.example.com,Opted out'];
  const two=await kit.load(files,value=>value.files.unshift({kind:'suppression',path:'Stops.csv',mapping:{email:'Email',reason:'Reason'}}));
  for(const id of ['Contacts.csv row 4','Contacts.csv row 5','Tasks.csv row 5'])assert.match(two.report.notCarried.find(row=>row.id===id)!.reason,/erased in Orbit/);
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual((await kit.people()).map(row=>row.split('|').slice(0,3).join('|')),['Anke Brandt|anke@kettle.example.com|contactable','Dora Ek|dora@thames.example.com|do_not_contact',
   'Eva, the\nfirst Lind|eva@kettle.example.com|contactable','Nora New|nora@new.example.com|contactable']);
  const copies=await importCopies(f.db);
  assert.ok(copies.includes('p0,Ana,"Eva, the\nfirst",Lind,c1,eva@kettle.example.com,0,false'),'The kept original has every other row as it was');
  for(const said of ['jonas@','Voss','cleo@','Dunn','Whisper'])assert.ok(!copies.includes(said),`${said} is in no plan, stop, reference or original`);
  assert.equal(await stopped(),1,'The new stop holds without the address');
 }finally{await kit.done();await f.dispose();}
}
/** New history on a deal comes in after its contact was erased or its company deleted. */
async function historyAfterErasure(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  assert.equal((await (await kit.load(export1())).apply())!.state,'completed');
  assert.ok((await f.request(`records/contact/${await kit.idOf('contacts','name','Cleo Dunn')}`,'DELETE',{confirmed:true})).ok);
  assert.ok((await f.request(`records/company/${await kit.idOf('companies','name','Kettle House')}`,'DELETE',{confirmed:true})).ok);
  const before=await kit.deals(),files=export1();
  // Changing the deal ID must not put a refused buyer back into custody.
  files['Deals.csv'].push('new-sale,Ana,Other order,c2,p4;p3,1200,Proposal,2099-05-02');
  files['Notes.csv'].push('n8,Ana,Signed by the managing director,d2,2026-01-25 10:00:00','n9,Ana,Asked for an earlier date,d1,2026-01-25 11:00:00');
  const two=await kit.load(files);
  assert.deepEqual(two.report.counts.note,{input:3,carried:3,notCarried:0});
  assert.match(two.report.notCarried.find(row=>row.id==='Deals.csv row 3')!.reason,/contact “p3”, which was erased in Orbit/);
  assert.ok(two.report.notCarried.some(row=>row.id==='Deals.csv row 5'));
  const saved=await (await f.request(`imports/${two.review.id}`)).json() as any;
  const deal=saved.rows.find((row:any)=>row.kind==='deal'&&row.location.row===3);
  assert.equal(deal.status,'rejected');
  assert.match(deal.reason,/erased contact/);
  assert.equal(saved.rows.find((row:any)=>row.kind==='deal'&&row.location.row===5).status,'rejected');
  assert.doesNotMatch(JSON.stringify(saved),/“p3”|Cleo|Dunn|cleo@/,'Only the immediate report quotes the refused source ID');
  assert.equal((await two.apply())!.state,'completed');
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual(await kit.rows("SELECT o.title,json_extract(t.payload_json,'$.text') FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='opportunity' JOIN opportunities o ON o.id=r.record_id WHERE t.kind='import.note' ORDER BY 2"),
   ['Spring order|Asked for an earlier date','Spring order|First talk','Summer order|Signed by the managing director']);
  assert.deepEqual(await kit.deals(),before);
  assert.doesNotMatch(await importCopies(f.db),/“p3”|p4;p3|Cleo|Dunn|cleo@/,'Neither the saved plan nor decoded originals bring the person back');
 }finally{await kit.done();await f.dispose();}
}
/** A newer export that names erased people in other rows keeps their address out and the rest right. */
async function erasedInOtherRows(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  const erase=async(name:string)=>assert.ok((await f.request(`records/contact/${await kit.idOf('contacts','name',name)}`,'DELETE',{confirmed:true})).ok);
  assert.ok((await f.request('records/contact','POST',{name:'Gil Native',email:'gil@reed.example.com'})).ok);await erase('Gil Native');
  const wide=(lines:string[],header:string,cells:Record<string,string>)=>lines.map((line,at)=>`${line},${at?cells[line.split(',')[0]]??'':header}`);
  const files=export1();files['Contacts.csv'].push('p6,Ana,Lone,Reader,,lone@reed.example.com,6,false');
  files['Contacts.csv']=wide(files['Contacts.csv'],'Company',{p6:'Care of jonas@kettle.example.com'});
  files['Deals.csv']=wide(files['Deals.csv'],'Contact Email',{d2:'cleo@thames.example.com'});
  const more=(value:any)=>{value.files[1].mapping.company_name='Company';value.files[2].customFields=['Contact Email'];};
  assert.equal((await (await kit.load(files,more)).apply())!.state,'completed');
  await erase('Cleo Dunn');await erase('Jonas Voss');
  const before=await kit.deals();
  files['Accounts.csv']=wide(files['Accounts.csv'],'Main Contact',{c2:'cleo@thames.example.com'});
  files['Contacts.csv'].push('p7,Ana,Second,Reader,,second@reed.example.com,7,false,Care of jonas@kettle.example.com','p8,Ana,Gil,Again,c1,gil@reed.example.com,8,false,');
  files['Deals.csv'].push('d9,Ana,New deal,c1,p1,9000,Proposal,2099-09-01,Cleo@Thames.example.com');
  files['Notes.csv'].push('n8,Ana,Signed by the managing director,d2,2026-01-25 10:00:00');
  files['Stops.csv']=['Email,Reason','gil@reed.example.com,Opted out'];
  const two=await kit.load(files,value=>{more(value);value.files.unshift({kind:'suppression',path:'Stops.csv',mapping:{email:'Email',reason:'Reason'}});});
  assert.deepEqual(two.report.counts.note,{input:2,carried:2,notCarried:0});assert.deepEqual(two.report.counts.deal,{input:4,carried:4,notCarried:0});
  assert.deepEqual(two.report.notCarried.map(row=>row.id),['Contacts.csv row 3','Contacts.csv row 4','Contacts.csv row 7','Contacts.csv row 8','Tasks.csv row 3']);
  assert.deepEqual(two.report.notes.filter(row=>/no amount/.test(row.reason)),[],'Every deal in the file has an amount');
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual((await kit.deals()).filter(row=>!row.startsWith('New deal')),before);
  assert.ok(!/cleo@/i.test(await importCopies(f.db)),'The address is in no other row either');
  // A new source ID cannot make an erased address live. The stop still survives anonymously.
  assert.deepEqual(await kit.rows("SELECT name FROM contacts WHERE email LIKE 'gil@%'"),[]);
  assert.doesNotMatch(await importCopies(f.db),/gil@|Gil Again|jonas@/i);
  const proof=await suppressionHashes(f.db,'gil@reed.example.com');
  assert.equal(await f.db.prepare(`SELECT ${suppressionPredicate(proof)} AS held`).first('held'),1);
  assert.equal(await f.db.prepare("SELECT count(*) n FROM crm_import_stops s,json_each(s.value_json,'$.asked') a WHERE a.value='gil@reed.example.com'").first('n'),0);
 }finally{await kit.done();await f.dispose();}
}
/** Erasing a person also clears a later file that had them again. */
async function laterFileCleared(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  // Without an address, only the record tells that the later file is about them.
  const files=export1();
  files['Contacts.csv'].push('p5,Ana,Silent,Partner,c2,,6,false');files['Notes.csv'].push('n5,Ana,Whispered twice,p5,2026-01-21 10:00:00');
  assert.equal((await (await kit.load(files)).apply())!.state,'completed');
  addNew(files);
  assert.equal((await (await kit.load(files)).apply())!.state,'completed');
  // One loading of the notes alone, as a larger export comes in several files.
  const notes=await kit.load({'Notes.csv':files['Notes.csv']},manifest=>{manifest.files=[{kind:'note',path:'Notes.csv',mapping:{text:'Note Content',occurred_at:'Created Time',deal_ids:'Parent ID.id'}}];manifest.stages={};});
  const copies=await importCopies(f.db);assert.ok(copies.includes('Silent')&&copies.includes('Whispered twice'));
  assert.ok((await f.request(`records/contact/${await kit.idOf('contacts','name','Silent Partner')}`,'DELETE',{confirmed:true})).ok);
  const left=await importCopies(f.db);
  assert.ok(!left.includes('Silent')&&!left.includes('Whispered twice'),'No plan, review or original keeps a copy');
  assert.equal(notes.review.rows.length,3);
 }finally{await kit.done();await f.dispose();}
}

/** The first read after legacy contact deletion retires retained deal links and source material. */
async function firstReadAfterLegacyDeletion(){
 const f=await launchFixture(),kit=await secondLoading(f);try{
  const files=export1();
  files['Tasks.csv']=files['Tasks.csv'].slice(0,2);
  const first=await kit.load(files);
  assert.equal((await first.apply())!.state,'completed');
  const id=await kit.idOf('contacts','name','Cleo Dunn');
  // The earlier native deletion ran without withdrawing all the linked
  // source material. No new erasure request can be made for a missing ID.
  await f.db.batch([
   f.db.prepare('DELETE FROM contacts WHERE id=?').bind(id),
   f.db.prepare("INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES('old-removal',?,'record.deleted','contact','erased','{}',?)").bind(f.actor,new Date().toISOString())
  ]);
  assert.ok((await importCopies(f.db)).includes(id));
  await f.restart();
  const review=await f.request('imports/'+first.review.id);
  assert.equal(review.status,200);
  assert.equal((await review.json() as {sourceWithdrawn?:boolean}).sourceWithdrawn,true);
  assert.ok(!(await importCopies(f.db)).includes(id));
  const again=await kit.load(files);
  assert.match(again.report.notCarried.find(row=>row.id==='Deals.csv row 3')!.reason,/contact “p3”, which was erased in Orbit/);
  assert.doesNotMatch(await importCopies(f.db),/“p3”|Cleo|Dunn|cleo@/);
  assert.deepEqual(await kit.rows("SELECT name FROM contacts WHERE contactability='do_not_contact'"),['Jonas Voss']);
 }finally{await kit.done();await f.dispose();}
}

test('RECORD-008 a newer export brings its new rows at their own cost, lists what differs, stops whoever said no since and can be taken back without lifting a stop',async t=>{
 for(const proof of [newRowsAndDifferences,unreadableRow,oneNewStop,stopAtAnotherAddress,stopAtEarlierAddress])await proof();
 await costAndUndo(t);
});
test('RECORD-008 DATA-002 a newer export that still has an erased person brings nothing of them back and everything else',async()=>{
 for(const proof of [erasedRecord,historyAfterErasure,erasedInOtherRows,laterFileCleared,firstReadAfterLegacyDeletion])await proof();
});
