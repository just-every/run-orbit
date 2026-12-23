import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseCsv} from '../../src/core/shared/csv';
import {defaultMapping,type ImportInput} from '../../src/core/features/imports/contracts';
import {currenciesNeedingRate} from '../../src/core/features/imports/deal-currency';
import {sourceStages,stageOutcomes} from '../../src/core/features/imports/deal-stages';
import {DoNotContactReason} from '../../src/core/features/operator/ui/do-not-contact-reason';
import {defaultCustomFields} from '../../src/core/features/operator/ui/imports-mapping';
import {finish,json} from './crm-import-flow';
import type {Fixture} from './pipedrive-files';

type File=ImportInput['files'][number];
const file=(kind:File['kind'],csv:string,mapping:Record<string,string>=defaultMapping('csv',kind,parseCsv(csv)[0])):File=>({kind,name:`${kind}.csv`,csv,mapping,separator:';'});
/** One reviewed import from the old CRM's files. Every proof takes its own back again, so each starts from an empty Orbit. */
async function imported(f:Fixture,files:File[],more:Partial<ImportInput>={}){
 const review=await json(await f.request('imports/dry-run','POST',{vendor:'csv',account:'Old CRM',files,stages:{},contactability:'mapped_permission',...more}));
 return {review,apply:()=>finish(f,review),undo:()=>finish(f,review,'undo')};
}
const rows=async(f:Fixture,query:string)=>(await f.db.prepare(query).all<any>()).results.map(row=>({...row}));

/** Finished tasks stay finished, times keep the clock they were written on, and an email without a time is refused as an email. */
export async function activities(f:Fixture){
 await f.db.prepare("UPDATE workspace_settings SET timezone='America/New_York' WHERE id='workspace'").run();
 const next=await imported(f,[file('company','id,name\n1,Firm'),file('contact','id,name,email\n3,Ana,ana@clock.example.test'),
  file('note','id,text,at,company\n5,Called,2026-01-20 16:40:00,1\n6,With zone,2026-01-20T16:40:00Z,1\n9,Two ways,03/04/2026,1\n10,Written,5 Feb 2026 09:00,1',{id:'id',text:'text',occurred_at:'at',company_ids:'company'}),
  file('email','id,title,at,person\n2,Prices,,3',{id:'id',title:'title',occurred_at:'at',contact_ids:'person'}),
  file('task','id,title,due,status,priority,company\n7,Old one,2026-01-10,Completed,Low,1\n8,Next one,2099-07-01 09:00,Not Started,Highest,1',{id:'id',title:'title',due_at:'due',status:'status',priority:'priority',company_ids:'company'}),
  file('deal','id,title,stage,status,close\n9,Evening win,Done,won,2026-01-20 21:15',{id:'id',title:'title',stage:'stage',status:'status',close_date:'close'})],{stages:{Done:f.stage}});
 assert.deepEqual(next.review.rows.filter((row:any)=>row.status==='rejected').map((row:any)=>row.reason).sort(),['The date “03/04/2026” does not say which number is the day and which is the month. Write it as YYYY-MM-DD.',
  'The occurrence time of this email is missing, unreadable or later than now. Map the column that says when it happened.']);
 await next.apply();
 assert.deepEqual((await rows(f,"SELECT occurred_at FROM timeline_entries WHERE kind='import.note' ORDER BY occurred_at")).map(row=>row.occurred_at),['2026-01-20T16:40:00.000Z','2026-01-20T21:40:00.000Z','2026-02-05T14:00:00.000Z']);
 assert.deepEqual(await rows(f,'SELECT title,due_at,status,priority FROM sales_tasks ORDER BY title'),[
  {title:'Next one',due_at:'2099-07-01T13:00:00.000Z',status:'open',priority:'high'},
  {title:'Old one',due_at:'2026-01-10T05:00:00.000Z',status:'completed',priority:'low'}]);
 assert.deepEqual(await rows(f,'SELECT closed_at FROM opportunities'),[{closed_at:'2026-01-21T02:15:00.000Z'}],'A deal won in the evening was not won that afternoon');
 await next.undo();
 await f.db.prepare("UPDATE workspace_settings SET timezone='UTC' WHERE id='workspace'").run();
}

/** A deal that was won or lost keeps the day it closed, and a file without a Status column says which stages are closed. */
export async function closedDeals(f:Fixture){
 const closed=()=>rows(f,'SELECT title,lifecycle,closed_at FROM opportunities ORDER BY title');
 const withStatus=await imported(f,[file('deal','id,title,stage,amount,close_date,status\n1,Old win,Done,900,2024-03-14,won\n2,Old loss,Done,100,2025-06-02,lost\n3,Won early,Done,70,2999-01-01,won\n4,Still open,Done,50,2024-01-01,open')],{stages:{Done:f.stage}});
 assert.match(JSON.stringify(withStatus.review.rows.find((row:any)=>row.displayName==='Won early')),/has no day it was won in the file/);
 await withStatus.apply();
 assert.deepEqual(await closed(),[
  {title:'Old loss',lifecycle:'lost',closed_at:'2025-06-02T00:00:00.000Z'},{title:'Old win',lifecycle:'won',closed_at:'2024-03-14T00:00:00.000Z'},
  {title:'Still open',lifecycle:'open',closed_at:null},{title:'Won early',lifecycle:'won',closed_at:null}]);
 await withStatus.undo();
 const files=[file('deal','id,title,stage,amount,close_date\n1,Won there,Closed Won,900,2024-03-14\n2,Lost there,Closed Lost to Competition,100,2025-06-02\n3,Open there,Negotiation,50,2999-01-01')],outcomes=stageOutcomes(files,{});
 assert.deepEqual(outcomes,{'Closed Won':'won','Closed Lost to Competition':'lost',Negotiation:'open'});
 assert.deepEqual(stageOutcomes(files,{Negotiation:'lost'}).Negotiation,'lost','the person importing has the last word');
 const byStage=await imported(f,files,{outcomes,stages:Object.fromEntries(sourceStages(files).map(stage=>[stage,f.stage]))});
 await byStage.apply();
 assert.deepEqual(await closed(),[
  {title:'Lost there',lifecycle:'lost',closed_at:'2025-06-02T00:00:00.000Z'},{title:'Open there',lifecycle:'open',closed_at:null},{title:'Won there',lifecycle:'won',closed_at:'2024-03-14T00:00:00.000Z'}]);
 await byStage.undo();
}

/** A company comes in by the website address another system exported. */
export async function websites(f:Fixture){
 const next=await imported(f,[
  file('company','id,name,website\n1,Plain,plain.example.test\n2,Home page,https://www.home.example.test/\n3,Deep page,http://deep.example.test/trade?ref=fair\n4,None,\n5,Not an address,ask Maria\n6,Twice,https://twice.example.test\n7,Twice again,www.twice.example.test',{id:'id',name:'name',domain:'website'}),
  file('contact','id,email,company_id\n10,ana@home.example.test,2',{id:'id',email:'email',company_ids:'company_id'})]);
 // An address nobody can read and one firm entered twice still wait for a person.
 assert.deepEqual(next.review.rows.filter((row:any)=>row.status==='rejected').map((row:any)=>row.location.row),[6,7,8]);
 await next.apply();
 assert.deepEqual(await rows(f,'SELECT name,primary_domain FROM companies ORDER BY name'),[
  {name:'Deep page',primary_domain:'deep.example.test'},{name:'Home page',primary_domain:'home.example.test'},
  {name:'None',primary_domain:null},{name:'Plain',primary_domain:'plain.example.test'}]);
 assert.equal(await f.db.prepare("SELECT c.name FROM contacts p JOIN companies c ON c.id=p.company_id WHERE p.email='ana@home.example.test'").first('name'),'Home page');
 await next.undo();
}

/** Deals in several currencies never pass one currency off as another. */
export async function currencies(f:Fixture){
 const csv='id,title,stage,amount,currency,status\n1,Home order,Won stage,900.00,USD,won\n2,London order,Won stage,12480.00,GBP,won\n3,Paris order,Open stage,1500.50,EUR,open\n4,No price yet,Open stage,,GBP,open';
 const headers=parseCsv(csv)[0],deals=file('deal',csv),source=[{...deals,customFields:defaultCustomFields('csv','deal',headers,deals.mapping)}],stages={'Won stage':f.stage,'Open stage':f.stage};

 // Without a rate from the owner, an amount in another currency waits and says what is missing.
 const unanswered=await imported(f,source,{stages});
 assert.deepEqual(unanswered.review.rows.map((row:any)=>row.status),['ready','rejected','rejected','ready']);
 assert.match(unanswered.review.rows[1].reason,/is GBP.*counts in USD.*what 1 GBP is worth/);

 const rated=await imported(f,source,{stages,rates:{GBP:'1.25',EUR:'1.1'}});
 assert.equal(rated.review.counts.rejected,0,JSON.stringify(rated.review.rows));
 await rated.apply();
 assert.deepEqual(await rows(f,"SELECT title,lifecycle,value_cents,json_extract(custom_fields_json,'$.\"Original value\"') AS original,json_extract(custom_fields_json,'$.\"Rate used\"') AS rate FROM opportunities ORDER BY title"),[
  {title:'Home order',lifecycle:'won',value_cents:90000,original:null,rate:null},
  {title:'London order',lifecycle:'won',value_cents:1560000,original:'GBP 12480.00',rate:'1 GBP = 1.25 USD'},
  {title:'No price yet',lifecycle:'open',value_cents:0,original:'GBP, no amount in the file',rate:null},
  {title:'Paris order',lifecycle:'open',value_cents:165055,original:'EUR 1500.50',rate:'1 EUR = 1.1 USD'},
 ]);

 // A deal's own rate wins over the one for its currency, and a rate of 1 is named for somebody to check.
 const own='id,title,stage,amount,currency,worth\n11,Old order,Won stage,100,GBP,1.31\n12,Trial,Won stage,2400,GBP,1\n13,New order,Won stage,100,GBP,\n14,Broken,Won stage,100,GBP,about 1.2',mapping={...defaultMapping('csv','deal',parseCsv(own)[0]),currency_rate:'worth'};
 assert.deepEqual(currenciesNeedingRate(parseCsv(own),mapping,'USD'),['GBP'],'One deal still needs the rate for its currency');
 const second=await imported(f,[file('deal',own,mapping)],{stages,rates:{GBP:'1.25'}});
 assert.deepEqual(second.review.rows.map((row:any)=>row.status),['ready','ready','ready','rejected']);
 assert.match(second.review.rows[1].reason,/counts 1 GBP as 1 USD/);
 assert.match(second.review.rows[3].reason,/rate is not a number above 0/);
 await second.apply();
 assert.deepEqual((await rows(f,"SELECT title,value_cents FROM opportunities WHERE title IN('Old order','Trial','New order') ORDER BY title")).map(deal=>Object.values(deal)),[['New order',12500],['Old order',13100],['Trial',240000]]);
 await second.undo();await rated.undo();
}

/** Deals and tasks keep the seller they belong to. */
export async function dealOwners(f:Fixture){
 const seller=await json(await f.request('settings/operators','POST',{email:'rui@ownership.test',displayName:'Rui'}));
 const next=await imported(f,[file('deal','id,title,stage,owner\n1,Hers,Open,Rui\n2,Left the firm,Open,Carla'),
  file('task','id,title,due,owner,deal\n9,Call back,2099-01-01T10:00:00Z,Rui,1',{id:'id',title:'title',due_at:'due',owner:'owner',deal_ids:'deal'})],{stages:{Open:f.stage},owners:{Rui:seller.id}});
 assert.deepEqual(next.review.owners.map((owner:any)=>[owner.value,owner.count,owner.ownerName]),[['Carla',1,null],['Rui',2,'Rui']]);
 await next.apply();
 assert.deepEqual(await rows(f,'SELECT title,owner_id FROM opportunities ORDER BY title'),[{title:'Hers',owner_id:seller.id},{title:'Left the firm',owner_id:null}]);
 assert.equal(await f.db.prepare("SELECT owner_id FROM sales_tasks WHERE title='Call back'").first('owner_id'),seller.id);
 await next.undo();
}

/** A lead who is already an imported contact does not stop the import. */
export async function leadAndContact(f:Fixture){
 const people=(lines:string)=>imported(f,[file('contact',`id,name,email,owner\n${lines}`)],{owners:{Ana:f.actor,Rui:null},contactability:'confirmed_contactable'});
 const contacts='c1,Niamh Kelleher,niamh@example.com,Ana',first=await people(contacts);await first.apply();
 const leads=await people('l1,Niamh Kelleher,niamh@example.com,Rui\nl2,Ines Falk,ines@example.com,Ana');
 assert.equal((await leads.apply()).job.state,'completed');
 const owners=async()=>(await rows(f,"SELECT c.name,x.owner_id FROM contacts c JOIN record_ownership x ON x.record_type='contact' AND x.record_id=c.id WHERE c.email IN('niamh@example.com','ines@example.com') ORDER BY c.name")).map(row=>Object.values(row));
 const expected=[['Ines Falk',f.actor],['Niamh Kelleher',f.actor]];
 assert.deepEqual(await owners(),expected,'The row that set the owner keeps its say');
 const again=await people(contacts);await again.apply();
 assert.deepEqual(await owners(),expected,'Importing the first file again changes nothing');
 await again.undo();await leads.undo();await first.undo();
}

/** An imported opt-out is told from a permission the file never gave. */
export async function mailStops(f:Fixture){
 const next=await imported(f,[
  file('contact','id,name,email,out,permission,bounce\nk1,Asked,asked@example.com,true,,\nk2,Bounced,bounced@example.com,,,550 mailbox unknown\nk3,Listed,listed@example.com,,,\nk4,Unknown,unknown@example.com,false,,\nk5,Agreed,agreed@example.com,,subscribed,\nk6,Asked without address,,true,,',{id:'id',name:'name',email:'email',dnc:'out',permission:'permission',bounce:'bounce'}),
  file('suppression','id,email,reason\ns1,listed@example.com,Bounced',{id:'id',email:'email',reason:'reason'})]);
 await next.apply();
 const people=await rows(f,'SELECT name,contactability,custom_fields_json FROM contacts ORDER BY name');
 assert.deepEqual(people.map(person=>[person.name,person.contactability,JSON.parse(JSON.parse(person.custom_fields_json).import_source).mailStop]),[
  ['Agreed','contactable',undefined],['Asked','do_not_contact','asked'],['Asked without address','do_not_contact','asked'],['Bounced','do_not_contact','held'],['Listed','do_not_contact','held'],['Unknown','do_not_contact','unknown']]);
 const says=(name:string)=>renderToStaticMarkup(createElement(DoNotContactReason,{record:people.find(person=>person.name===name)!}));
 assert.match(says('Asked'),/The file said they asked for no email\./);
 assert.match(says('Unknown'),/The file did not say that they agreed to email\./);
 // Somebody the file cleared was stopped later, so the page does not blame the import.
 const stopped=renderToStaticMarkup(createElement(DoNotContactReason,{record:{...people.find(person=>person.name==='Agreed')!,contactability:'do_not_contact'}}));
 assert.match(stopped,/asked somebody here for no email since/);assert.doesNotMatch(stopped,/unless the file said/);
 await next.undo();
}

/** An imported note shows every line on its record, not only the first. */
export async function noteWords(){
 // The page module brings its stylesheets along; Node has no use for them.
 const hooks=registerHooks({resolve:(specifier,context,next)=>specifier.endsWith('.css')?{url:'data:text/javascript,',shortCircuit:true}:next(specifier,context)});
 const {timelineEntry}=await import('../../src/core/features/operator/ui/record/timeline-entries');hooks.deregister();
 const entry=timelineEntry({kind:'opportunity',recordId:'deal',contactNames:new Map(),reload:()=>{},line:{id:'1',kind:'import.note',occurredAt:'2027-01-20T16:40:00.000Z',recordedAt:'2027-01-29T09:00:00.000Z',
  actorType:'import',actorName:'Old CRM',sourceName:'csv',payload:{text:'12,480 pounds is fine until the end of February.\nDeposit half, rest before the truck leaves.'}}});
 assert.equal(entry?.title,'12,480 pounds is fine until the end of February.');
 assert.match(String(entry?.line),/Deposit half, rest before the truck leaves\./);
}
