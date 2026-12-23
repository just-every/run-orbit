import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {addNew,change,export1,secondLoading} from '../support/second-loading-proof';

test('RECORD-008 a second loading with one new opt-out completes and leaves earlier stops as they are',async()=>{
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
  assert.deepEqual((await kit.people()).slice(0,4).map(row=>row.split('|')[2]),['do_not_contact','contactable','contactable','do_not_contact'],'Undo lifts only the stop that import brought');
 }finally{await kit.done();await f.dispose();}
});

test('RECORD-008 a new opt-out stops the person its row points to, also at another address',async()=>{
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
});

test('RECORD-008 a second loading brings new rows and lists every row that differs, without taking it over',async()=>{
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
});
test('RECORD-008 a record erased in Orbit does not hold up the next loading',async()=>{
 const f=await launchFixture(),kit=await secondLoading(f);try{
  assert.equal((await (await kit.load(export1())).apply())!.state,'completed');
  assert.ok((await f.request(`records/contact/${await kit.idOf('contacts','name','Jonas Voss')}`,'DELETE',{confirmed:true})).ok);
  const files=export1();addNew(files);
  const two=await kit.load(files);
  assert.match(two.report.notCarried.find(row=>row.id==='Contacts.csv row 3')!.reason,/erased in Orbit/);
  assert.equal((await two.apply())!.state,'completed');
  assert.deepEqual((await kit.people()).map(row=>row.split('|')[0]),['Anke Brandt','Cleo Dunn','Dora Ek','Nora New']);
 }finally{await kit.done();await f.dispose();}
});
