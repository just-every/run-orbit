import assert from 'node:assert/strict';
import type {TestContext} from 'node:test';
import {orbitPeople} from '../../src/core/features/agent-door/people';
import {moneyTools} from '../../src/core/features/agent-door/refunds';
import {IngestionRepository} from '../../src/core/features/ingestion/repository';
import {createSignalIngress} from '../../src/core/features/ingestion/routes';
import {dealPayments,salesNow} from '../../src/core/features/ingestion/sales-view';
import {dealMoney} from '../../src/core/features/refunds/ledger';
import type {SourceSecurity} from '../../src/core/platform/source-security';
import {launchFixture} from './launch-fixture';

const at=(day:number)=>`2026-12-${String(day).padStart(2,'0')}T12:00:00.000Z`;
const record=(id:string)=>({type:'opportunity',id});
const price={currency:'USD',amountMinor:68000};
const totals=(payments:number)=>payments?[{currency:'USD',received_minor:payments*68000,returned_minor:0,payments,amount_unknown:0}]:[];

async function report(db:D1Database,operator:string,deal:string,source:string,reference:string,amount_minor:number){
 const unexpected=():never=>{throw new Error('A payment report needs no network access');};
 const bindings={DB:db,ASSETS:{fetch:unexpected,connect:unexpected}};
 const person=await orbitPeople(bindings).person(operator),agent={id:'bookkeeper',name:'Bookkeeper'};
 assert.ok(person);
 const tool=moneyTools(bindings).find(tool=>tool.name==='orbit.payments.record')!;
 const {result}=await tool.run({opportunity_id:deal,source,reference,amount_minor,currency:'USD',paid_at:at(12)},{
  db,person,agent,actor:{agent,for:{id:person.id,name:person.name},label:agent.name},approvers:[],scopes:['records:write'],
  operationId:crypto.randomUUID(),idempotencyKey:crypto.randomUUID(),origin:'https://orbit.test',seed:'orbit',door:'embedded',now:Date.now,emit:()=>{},
 });
 const saved=result as {recorded:boolean;payments:unknown[];paid:unknown[]};
 assert.equal(saved.recorded,true);
 return saved;
}

/** SIGNAL-003/004. The source can identify a payment before it tells us which deal it paid for. */
export async function exercisePaymentAllocation(context:TestContext,security:SourceSecurity,sign:(secret:string,body:string,timestamp:string)=>Promise<string>){
 const f=await launchFixture();
 try{
  const clock=context.mock.timers;
  clock.enable({apis:['Date'],now:Date.parse(at(1))});
  const source=async(id:string,name=id)=>{
   const secret=crypto.randomUUID();
   await new IngestionRepository(f.db).configure({id,name,secret,enabled:true},security);
   return async(event:object,status=201)=>{
    const body=JSON.stringify(event),timestamp=String(Math.floor(Date.now()/1000));
    const response=await createSignalIngress(f.db,security).request(`https://orbit.test/${id}`,{method:'POST',body,
     headers:{'X-Orbit-Timestamp':timestamp,'X-Orbit-Signature':await sign(secret,body,timestamp)}});
    assert.equal(response.status,status,await response.clone().text());
    return response.json() as Promise<{id:string;linked?:boolean;held?:string;replayed?:boolean}>;
   };
  };
  const quotes=await source('quotation-desk'),counterfoil=await source('counterfoil');
  const {id:company_id}=await f.records.save('company',{name:'Synthetic buyer'},f.actor);
  const email='procurement@synthetic.test',other='north@synthetic.test';
  const person=async(name:string,email:string)=>(await f.records.save('contact',{company_id,name,email},f.actor)).id;
  const procurement=await person('Procurement',email),primary=await person('North',other);
  const deal=async(...people:string[])=>(await f.records.save('opportunity',{title:'Same title',company_id,stage_id:f.stage,value_cents:68000,
   primary_contact_id:people[0],contact_ids:people},f.actor)).id;
  const south=await deal(procurement);
  clock.setTime(Date.parse(at(4)));
  await quotes({eventId:'signed',type:'proposal.signed',record:record(south),occurredAt:at(4),data:{offer:{id:'Q-410',revision:2,...price}}});
  clock.setTime(Date.parse(at(5)));
  await f.records.lifecycle(south,'won','Signed',f.actor);
  clock.setTime(Date.parse(at(10)));
  const north=await deal(primary,procurement);
  clock.setTime(Date.parse(at(11)));
  await quotes({eventId:'changed',type:'proposal.changed',record:record(north),occurredAt:at(11),data:{offer:{id:'Q-412',revision:1,...price}}});
  for(const address of [email,other])await counterfoil({eventId:'stop-'+address,type:'email.unsubscribed',subject:'Stop',email:address,occurredAt:at(11)});

  const sales=(opportunityId?:string,since?:string)=>salesNow(f.db,{opportunityId,since,limit:10},new Date().toISOString());
  const check=async(southIds:string[],northIds:string[],count=southIds.length+northIds.length)=>{
   const all=await sales();
   assert.deepEqual(all.came_in,totals(count));
   for(const [id,expected] of [[south,southIds],[north,northIds]] as const){
    const current=all.deals.find(deal=>deal.id===id)!;
    assert.equal(current.lifecycle,id===south?'won':'open');
    assert.deepEqual(current.contacts.map(person=>[person.id,person.no_email]),id===south?[[procurement,true]]:[[primary,true],[procurement,true]]);
    assert.deepEqual(current.offers.map(offer=>[offer.id,offer.revision,offer.state]),id===south?[['Q-410',2,'signed']]:[['Q-412',1,'changed, not sent yet']]);
    assert.deepEqual(current.payments.map(p=>p.signal_id).sort(),[...expected].sort(),id===south?'South receipts':'North receipts');
    const filtered=await sales(id);
    assert.deepEqual(filtered.deals,[current]);
    assert.deepEqual(filtered.came_in,totals(expected.length));
    assert.deepEqual(await dealPayments(f.db,id),current.payments);
    assert.deepEqual((await dealMoney(f.db,id)).paid,expected.length?[{currency:'USD',amount_minor:68000*expected.length}]:undefined);
   }
   return all;
  };
  const payment={id:'P-591',offerId:'Q-410',kind:'payment',...price};
  const settlement={eventId:'settlement-591',type:'payment.received',occurredAt:at(12),email,data:{payment}};
  const allocation={...settlement,eventId:'allocation-591',occurredAt:at(13),record:record(south)};
  const history=async()=>(await f.db.prepare(`SELECT s.id,s.source_event_id,s.occurred_at,s.received_at,s.payload_json,s.payload_hash,s.linking_basis,
   l.record_id,l.linking_basis AS basis,t.payload_json AS activity,r.record_id AS timeline
   FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity'
   JOIN timeline_entries t ON t.id=s.id JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='opportunity'
   WHERE s.source_id='counterfoil' AND s.type='payment.received' ORDER BY s.occurred_at`).all()).results;
  clock.setTime(Date.parse(at(12)));
  const first=await counterfoil(settlement);
  await check([],[first.id]);
  const [inferred]=await history();
  assert.equal(inferred!.basis,'Exact address and the only open deal');
  assert.equal(inferred!.record_id,north);
  assert.equal(inferred!.timeline,north);
  clock.setTime(Date.parse(at(13)));
  const explicit=await counterfoil(allocation);
  const corrected=await check([explicit.id],[]);
  assert.deepEqual(corrected.open,[]);
  assert.equal(corrected.deals.find(deal=>deal.id===south)!.payments[0]!.offer_id,'Q-410');
  assert.deepEqual((await sales(undefined,at(12))).deals,corrected.deals,'A returning reader sees both the credit and its removal');
  const changedNorth=await sales(north,at(12));
  assert.deepEqual(changedNorth.deals.map(deal=>deal.id),[north]);
  assert.deepEqual(changedNorth.came_in,[]);
  const saved=await history();
  assert.equal(saved.length,2);
  assert.deepEqual(saved[0],inferred,'The original inference and Activity stay on North');
  assert.equal(saved[1]!.basis,'Explicit Orbit record ID');
  assert.equal(saved[1]!.record_id,south);
  assert.equal(saved[1]!.timeline,south);
  await f.restart();
  assert.deepEqual(await check([explicit.id],[]),corrected,'Read the stored history before replay');
  for(const [event,id] of [[settlement,first.id],[allocation,explicit.id]] as const)
   assert.deepEqual(await counterfoil(event),{id,replayed:true});
  await counterfoil({...allocation,record:record(north)},409);
  assert.deepEqual(await history(),saved);
  assert.deepEqual(await check([explicit.id],[]),corrected);
  // A copy on the displaced deal stays recorded. The tool's required lists show no money there.
  const copy=await report(f.db,f.actor,north,'Counterfoil','P-591',68000);
  assert.deepEqual([copy.payments,copy.paid],[[],[]]);
  await check([explicit.id],[]);

  // Another receipt for this offer, in reverse order, and a different source with the same display name and reference.
  const second={...settlement,eventId:'settlement-592',data:{payment:{...payment,id:'P-592'}}};
  const assigned=await counterfoil({...second,eventId:'allocation-592',occurredAt:at(13),record:record(south)});
  const late=await counterfoil(second);
  assert.deepEqual(await counterfoil(second),{id:late.id,replayed:true});
  const independent=await (await source('other-counterfoil','counterfoil'))({...settlement,record:record(north)});
  await f.restart();
  await check([explicit.id,assigned.id],[independent.id]);

  // A partial update follows the allocation, even with North still the only open deal.
  clock.setTime(Date.parse(at(14)));
  const update={...settlement,eventId:'update-591',occurredAt:at(14),data:{payment:{id:'P-591'}}};
  const latest=await counterfoil(update);
  assert.equal((await history()).find(row=>row.id===latest.id)!.record_id,south);
  await check([latest.id,assigned.id],[independent.id]);

  // A different event actually names the other deal. Neither record has authority to take this receipt.
  clock.setTime(Date.parse(at(15)));
  await counterfoil({...allocation,eventId:'disputed-591',occurredAt:at(15),record:record(north)});
  await f.restart();
  const disputed=await check([assigned.id],[independent.id],3);
  assert.deepEqual(disputed.open,[],'A linked conflict cannot be fixed with a second join');
  for(const deal of disputed.deals)assert.ok(deal.todo.some(line=>line.includes('P-591')&&line.includes('counterfoil')&&line.includes('no deal')));
  const held=await counterfoil({...update,eventId:'again-591'});
  assert.equal(held.linked,false);
  assert.match(held.held!,/different deals/);
  assert.deepEqual((await check([assigned.id],[independent.id],3)).open.map(line=>line.signal_id),[held.id]);

  // Two returns of the same receipt stay distinct.
  for(const day of [14,15])await counterfoil({...second,eventId:'refund-'+day,type:'payment.refunded',occurredAt:at(day),
   data:{payment:{id:'P-592',currency:'USD',amountMinor:1000}}});
  // The explicit allocation can be older than the inferred update. The newer currency cannot reuse a USD price.
  await counterfoil({...settlement,eventId:'settlement-593',occurredAt:at(14),data:{payment:{id:'P-593',currency:'EUR'}}});
  await counterfoil({...allocation,eventId:'allocation-593',data:{payment:{...payment,id:'P-593'}}});
  const final=await sales();
  assert.deepEqual(final.came_in.find(total=>total.currency==='USD'),{...totals(3)[0],returned_minor:2000});
  assert.equal(final.came_in.find(total=>total.currency==='EUR')!.amount_unknown,1);
  assert.deepEqual((await dealPayments(f.db,north)).map(p=>p.signal_id),[independent.id]);
  const paid=await dealPayments(f.db,south);
  assert.equal(paid.find(p=>p.id==='P-593')!.amount_minor,null);
  assert.deepEqual(paid.filter(p=>p.direction==='returned').map(p=>p.day),['2026-12-14','2026-12-15']);
  assert.deepEqual((await dealMoney(f.db,south)).paid,[{currency:'USD',amount_minor:68000}]);
  // A different bank's receipt on North may reuse a reference that was once inferred there.
  const bank=await report(f.db,f.actor,north,'Independent bank','P-593',34000);
  assert.deepEqual(bank.paid,[{currency:'USD',amount_minor:102000}]);
  await f.restart();
  assert.deepEqual((await dealMoney(f.db,north)).payments,bank.payments);
  assert.equal((await sales(north)).came_in[0]!.received_minor,102000);
  assert.equal((await sales()).came_in.find(total=>total.currency==='USD')!.received_minor,238000);
  await counterfoil({...update,eventId:'disputed-593',occurredAt:at(15),record:record(north),data:{payment:{id:'P-593'}}});
  assert.deepEqual((await dealMoney(f.db,north)).payments,bank.payments,'A dispute in counterfoil leaves the bank receipt alone');
  assert.equal((await sales()).came_in.find(total=>total.currency==='USD')!.received_minor,238000);
  assert.equal(await f.db.prepare('SELECT count(*) AS n FROM outbound_messages').first('n'),0);
 }finally{context.mock.timers.reset();await f.dispose();}
}
