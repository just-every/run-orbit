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

const at=(day:number)=>new Date(Date.UTC(2026,11,day,12)).toISOString();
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
  const history=async(issuer='counterfoil')=>(await f.db.prepare(`SELECT s.id,s.source_event_id,s.occurred_at,s.received_at,s.payload_json,s.payload_hash,s.linking_basis,
   l.record_id,l.linking_basis AS basis,t.payload_json AS activity,r.record_id AS timeline
   FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity'
   JOIN timeline_entries t ON t.id=s.id JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='opportunity'
   WHERE s.source_id=? AND s.type IN('payment.received','payment.refunded') ORDER BY s.occurred_at`).bind(issuer).all()).results;
  clock.setTime(Date.parse(at(12)));
  const first=await counterfoil(settlement);
  const unresolved=await check([],[],1);
  assert.deepEqual(unresolved.unassigned.map(p=>[p.signal_id,p.source_id,p.id,p.offer_id,p.amount_minor]),
   [[first.id,'counterfoil','P-591','Q-410',68000]]);
  assert.ok(unresolved.deals.find(deal=>deal.id===north)!.todo.includes(unresolved.unassigned[0]!.next));
  const [inferred]=await history();
  assert.equal(inferred!.basis,'Exact address and the only open deal');
  assert.equal(inferred!.record_id,north);
  assert.equal(inferred!.timeline,north);
  const reported=await report(f.db,f.actor,north,'Card statement','P-591',68000);
  assert.deepEqual([reported.payments,reported.paid],[[],[]]);
  clock.setTime(Date.parse(at(13)));
  const explicit=await counterfoil(allocation);
  const corrected=await check([explicit.id],[]);
  const [review]=corrected.possible_copies;
  assert.deepEqual([review!.opportunity_id,review!.matches[0]!.opportunity_id],[north,south]);
  for(const id of [north,south])assert.deepEqual((await sales(id,at(12))).possible_copies,[review]);
  assert.deepEqual(corrected.unassigned,[]);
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

  // Six independent tills use the same display name, receipt number and event IDs.
  // P = payment by address, A = explicit assignment without a price, R = partial refund by address.
  const orders=['PAR','PRA','APR','ARP','RPA','RAP'];
  const cases=[];
  for(const order of orders){
   clock.setTime(Date.parse(at(16)));
   const issuer='till-'+order.toLowerCase(),till=await source(issuer,'Till');
   const address=issuer+'@synthetic.test',buyer=await person('Buyer',address);
   const sale=async()=>(await f.records.save('opportunity',{title:'Same title',company_id,stage_id:f.stage,value_cents:42537,
    primary_contact_id:buyer,contact_ids:[buyer]},f.actor)).id;
   const q1=await sale();
   await f.records.lifecycle(q1,'won','Signed',f.actor);
   clock.setTime(Date.parse(at(17)));
   const q2=await sale();
   await till({eventId:'stop',type:'email.unsubscribed',subject:'Stop',email:address,occurredAt:at(17)});
   await till({eventId:'offer',type:'proposal.sent',record:record(q2),occurredAt:at(17),data:{offer:{id:'Q2'}}});
   const P={eventId:'paid',type:'payment.received',email:address,occurredAt:at(18),data:{payment:{id:'R1',amountMinor:42537,currency:'USD'}}};
   const A={...P,eventId:'assigned',record:record(q1),occurredAt:at(19),data:{payment:{id:'R1'}}};
   const R={...P,eventId:'returned',type:'payment.refunded',occurredAt:at(20),data:{payment:{id:'R1',amountMinor:10634,currency:'USD'}}};
   const events:Record<string,object>={P,A,R},ids:Record<string,string>={};
   for(const [i,step] of [...order].entries()){
    clock.setTime(Date.parse(at(21+i)));
    const seen=await till(events[step]!);
    assert.equal(seen.linked,true);
    ids[step]=seen.id;
   }
   const saved=await history(issuer),original=saved.find(row=>row.id===ids.R)!;
   const inferred=order.indexOf('R')<order.indexOf('A');
   assert.equal(saved.length,3);
   assert.deepEqual([original.record_id,original.timeline],inferred?[q2,q2]:[q1,q1]);
   cases.push({order,issuer,till,q1,q2,ids,saved,A,R,inferred});
  }
  await f.restart();
  const receipts=await salesNow(f.db,{since:at(15),limit:20},at(23));
  const cash=(n:number)=>[{currency:'USD',received_minor:n*42537,returned_minor:n*10634,payments:n,amount_unknown:0}];
  assert.deepEqual(receipts.came_in,cash(orders.length));
  for(const {order,issuer,till,q1,q2,ids,saved,R,inferred} of cases){
   for(const id of [q1,q2]){
    const current=receipts.deals.find(deal=>deal.id===id)!;
    assert.equal(current.lifecycle,id===q1?'won':'open');
    assert.equal(current.contacts[0]!.no_email,true);
    assert.deepEqual(current.payments.map(p=>[p.signal_id,p.direction,p.amount_minor]),id===q1?[[ids.A,'in',42537],[ids.R,'returned',10634]]:[],order);
   assert.deepEqual(current.retained,id===q1?[{currency:'USD',amount_minor:31903}]:[],order);
    const filtered=await sales(id);
    assert.deepEqual(filtered.deals,[current],order);
    assert.deepEqual(filtered.came_in,id===q1?cash(1):[],order);
    assert.deepEqual(await dealPayments(f.db,id),current.payments,order);
   }
   const kept=await dealMoney(f.db,q1);
   assert.equal(kept.paid![0]!.amount_minor-kept.refunded![0]!.amount_minor,31903,order);
   assert.deepEqual(await dealMoney(f.db,q2),{},order);
   if(inferred)assert.deepEqual((await sales(q2,at(20+order.indexOf('A')))).deals.map(deal=>deal.payments),[[]],order);
   assert.deepEqual(await till(R),{id:ids.R,replayed:true});
   assert.deepEqual(await history(issuer),saved);
  }
  // A second partial return counts once. A missing amount cannot borrow the receipt's price.
  const {till,q1,q2,A,R,ids}=cases.find(item=>item.order==='PRA')!;
  clock.setTime(Date.parse(at(25)));
  const partial={...R,eventId:'partial',occurredAt:at(24)};
  const another=await till(partial);
  assert.deepEqual(await till(partial),{id:another.id,replayed:true});
  const unknown=await till({...R,eventId:'unknown',occurredAt:at(25),data:{payment:{id:'R1'}}});
  await f.restart();
  const returns=await sales(q1,at(23));
  assert.deepEqual(returns.came_in,[{currency:'USD',received_minor:0,returned_minor:10634,payments:0,amount_unknown:0},
   {currency:null,received_minor:null,returned_minor:null,payments:0,amount_unknown:1}]);
  assert.deepEqual(returns.deals[0]!.payments.map(p=>[p.signal_id,p.amount_minor]),[[ids.A,42537],[ids.R,10634],[another.id,10634],[unknown.id,null]]);
  assert.deepEqual((await dealMoney(f.db,q1)).refunded,[{currency:'USD',amount_minor:21268}]);
  assert.deepEqual(returns.deals[0]!.retained,[{currency:'USD',amount_minor:null},{currency:null,amount_minor:null}]);
  assert.deepEqual((await sales(q2,at(23))).deals,[],'Later returns on Q1 do not change Q2 again');
  // An explicit dispute removes the credit and the returns, without losing any cash or affecting another till.
  clock.setTime(Date.parse(at(26)));
  await till({...A,eventId:'disputed',occurredAt:at(26),record:record(q2)});
  await f.restart();
  for(const id of [q1,q2]){
   assert.deepEqual(await dealPayments(f.db,id),[]);
   const disputed=await sales(id);
   assert.deepEqual(disputed.came_in,[]);
   assert.ok(disputed.deals[0]!.todo.some(line=>line.includes('Refund')&&line.includes('R1')&&line.includes('no deal')));
  }
  const all=await sales(undefined,at(15));
  assert.deepEqual(all.came_in,[{...cash(6)[0],returned_minor:7*10634},{currency:null,received_minor:null,returned_minor:null,payments:0,amount_unknown:1}]);
  assert.deepEqual((await sales(cases[0]!.q1)).came_in,cash(1));

  // The same till reuses a number for a deposit and a payment. A return without
  // a kind cannot choose between them, and a held return is still open.
  clock.setTime(Date.parse(at(30)));
  const shared={id:'R2',currency:'USD',amountMinor:42537},back={...shared,amountMinor:10634};
  const pending=await till({...R,eventId:'held',email:undefined,occurredAt:at(27),data:{payment:{...back,kind:'payment'}}});
  assert.equal(pending.linked,false);
  const deposit=await till({...A,eventId:'deposit',record:undefined,occurredAt:at(28),data:{payment:{...shared,kind:'deposit'}}});
  await till({...R,eventId:'unspecified',occurredAt:at(29),data:{payment:back}});
  const balance=await till({...A,eventId:'balance',occurredAt:at(30),data:{payment:{...shared,kind:'payment'}}});
  assert.deepEqual(await dealPayments(f.db,q2),[],'An address alone cannot assign a deposit');
  assert.deepEqual((await dealPayments(f.db,q1)).map(p=>p.signal_id),[balance.id],'A kindless return may still belong to the deposit');
  assert.ok((await sales(q2)).unassigned.some(p=>p.signal_id===deposit.id));
  const assignedDeposit=await till({...A,eventId:'deposit-allocation',record:record(q2),occurredAt:at(30),data:{payment:{id:'R2',kind:'deposit'}}});
  const separate=await sales(undefined,at(26));
  assert.deepEqual(separate.came_in,cash(2));
  assert.ok(separate.open.some(row=>row.signal_id===pending.id));
  for(const [id,expected] of [[q1,balance.id],[q2,assignedDeposit.id]] as const){
   assert.deepEqual((await dealPayments(f.db,id)).map(p=>p.signal_id),[expected]);
   assert.ok(separate.deals.find(deal=>deal.id===id)!.todo.some(line=>line.includes('R2')&&line.includes('no deal')));
  }
  const unnamed=await till({...A,eventId:'without-kind',occurredAt:at(30),data:{payment:{id:'R2'}}});
  const checked=await sales(undefined,at(26));
  assert.deepEqual(checked.came_in,separate.came_in);
  assert.deepEqual(checked.balance_issues.find(line=>line.assignments)?.assignments,[{signal_id:unnamed.id,opportunity_id:q1}]);

  // S is a signature naming Q1. Only A assigns the receipt. Cover all six
  // orders of S/P/A and of P/R/A, pausing after SP and PS to check each book.
  const full=()=>salesNow(f.db,{limit:100},at(39));
  const beforeBooks=await full();
  const books=[];
  for(const order of ['SPRA','PSRA','PARS','APSR','ASRP','RPSA','RSAP']){
   const issuer='desk-'+order.toLowerCase(),post=await source(issuer,'Till');
   const address=issuer+'@synthetic.test',buyer=await person('Buyer',address);
   const amount=order.endsWith('RA')?68003:71489,returned=15423;
   const sale=async()=>(await f.records.save('opportunity',{title:'Same price',company_id,stage_id:f.stage,value_cents:amount,
    primary_contact_id:buyer,contact_ids:[buyer]},f.actor)).id;
   clock.setTime(Date.parse(at(31)));
   const earlier=await sale();
   await f.records.lifecycle(earlier,'won','Signed',f.actor);
   clock.setTime(Date.parse(at(32)));
   const later=await sale(),assignedTo=order==='SPRA'?later:earlier;
   await post({eventId:'stop',type:'email.unsubscribed',subject:'Stop',email:address,occurredAt:at(32)});
   const price={currency:'USD',amountMinor:amount};
   await post({eventId:'sent',type:'proposal.sent',record:record(later),occurredAt:at(32),data:{offer:{id:'Q2',...price}}});
   const events:Record<string,object>={
    S:{eventId:'signed',type:'proposal.signed',record:record(earlier),occurredAt:at(31),data:{offer:{id:'Q1',...price}}},
    P:{eventId:'paid',type:'payment.received',email:address,occurredAt:at(33),data:{payment:{id:'R1',offerId:'Q1',...price}}},
    A:{eventId:'assigned',type:'payment.received',record:record(assignedTo),occurredAt:at(34),data:{payment:{id:'R1'}}},
    R:{eventId:'returned',type:'payment.refunded',email:address,occurredAt:at(35),data:{payment:{id:'R1',amountMinor:returned,currency:'USD'}}},
   };
   const ids:Record<string,string>={};
   const deliver=async(step:string)=>{
    clock.setTime(Date.parse(at(36+order.indexOf(step))));
    const seen=await post(events[step]!);
    assert.equal(seen.linked,true,order);
    ids[step]=seen.id;
   };
   for(const step of order.endsWith('RA')?order.slice(0,2):order)await deliver(step);
   books.push({order,issuer,earlier,later,assignedTo,amount,returned,ids,deliver,events,post,saved:await history(issuer)});
  }
  const readBooks=async()=>{
   const all=await full(),recent=await salesNow(f.db,{since:at(30),limit:20},at(39));
   assert.equal(all.more,false);
   assert.deepEqual(all.open,beforeBooks.open,'Earlier holds stay open. No linked receipt needs a second join.');
   assert.deepEqual(all.unassigned,[...beforeBooks.unassigned,...recent.unassigned]);
   assert.deepEqual(all.deals,[...recent.deals,...beforeBooks.deals]);
   const usd=(list:typeof all.came_in)=>list.find(t=>t.currency==='USD')!;
   for(const key of ['payments','received_minor','returned_minor'] as const)
    assert.equal(usd(all.came_in)[key],usd(beforeBooks.came_in)[key]!+usd(recent.came_in)[key]!);
   return recent;
  };
  const expectedCash=(returns:number)=>[{currency:'USD',received_minor:books.reduce((sum,b)=>sum+b.amount,0),returned_minor:returns*15423,payments:books.length,amount_unknown:0}];
  const pendingBooks=books.filter(b=>b.order.endsWith('RA'));
  for(const refunded of [false,true]){
   await f.restart();
   const all=await readBooks();
   assert.deepEqual(all.came_in,expectedCash(refunded?7:5));
   assert.deepEqual(all.open,separate.open);
   assert.equal(all.unassigned.length,refunded?4:2);
   for(const {order,issuer,earlier,later,amount,returned,ids,saved,deliver} of pendingBooks){
    const activity=order.startsWith('S')?earlier:later;
    assert.deepEqual([saved[0]!.record_id,saved[0]!.timeline],[activity,activity]);
    const lines=all.unassigned.filter(p=>p.source_id===issuer);
    assert.deepEqual(lines.map(p=>[p.id,p.signal_id,p.offer_id,p.direction,p.amount_minor]),[
     ['R1',ids.P,'Q1','in',amount],...refunded?[['R1',ids.R,null,'returned',returned]]:[],
    ]);
    assert.match(lines[0]!.next,/R1.*Q1.*no explicit deal assignment.*no deal.*issuer.*payment ID.*Do not record it again.*campaign/);
    for(const id of [earlier,later]){
     const current=all.deals.find(d=>d.id===id)!,filtered=await sales(id);
     assert.deepEqual(filtered.deals,[current]);
     assert.deepEqual(filtered.unassigned,id===activity?lines:[]);
     assert.deepEqual([filtered.came_in,current.payments,current.retained,await dealMoney(f.db,id)],[[],[],[],{}]);
     if(id===activity)for(const line of lines)assert.ok(current.todo.includes(line.next)&&line.next.includes(issuer));
    }
    await deliver(refunded?'A':'R');
   }
  }
  await f.restart();
  const settled=await readBooks();
  assert.deepEqual(settled.came_in,expectedCash(7));
  assert.deepEqual(settled.unassigned,[]);
  for(const {order,issuer,earlier,later,assignedTo,amount,returned,ids,saved,post,events} of books){
   for(const id of [earlier,later]){
    const current=settled.deals.find(d=>d.id===id)!,filtered=await sales(id),credited=id===assignedTo;
    assert.deepEqual(filtered.deals,[current],order);
    assert.deepEqual(filtered.came_in,credited?[{currency:'USD',received_minor:amount,returned_minor:returned,payments:1,amount_unknown:0}]:[],order);
    assert.deepEqual(current.payments.map(p=>[p.source_id,p.signal_id,p.offer_id,p.amount_minor]),credited?[[issuer,ids.A,'Q1',amount],[issuer,ids.R,null,returned]]:[],order);
    assert.deepEqual(current.retained,credited?[{currency:'USD',amount_minor:amount-returned}]:[],order);
    assert.deepEqual(await dealPayments(f.db,id),current.payments,order);
    assert.deepEqual(current.offers.map(o=>[o.id,o.state]),id===earlier?[['Q1','signed']]:[['Q2','sent']]);
    assert.equal(current.lifecycle,id===earlier?'won':'open');
    assert.equal(current.contacts[0]!.no_email,true);
    assert.ok(!current.todo.some(line=>line.includes('R1')));
    if(order.endsWith('RA')){
     const changed=await sales(id,at(38));
     assert.deepEqual(changed.deals,[current],'Explicit allocation updates both the credited and displaced deals');
     assert.ok(changed.came_in.every(total=>total.returned_minor===0),'An assignment does not report a new return');
    }
   }
   for(const step of order)assert.deepEqual(await post(events[step]!),{id:ids[step],replayed:true});
   const original=await history(issuer);
   assert.equal(original.length,3);
   for(const row of saved)assert.deepEqual(original.find(r=>r.id===row.id),row,order);
  }
  assert.deepEqual(await readBooks(),settled);
  assert.equal(await f.db.prepare('SELECT count(*) AS n FROM outbound_messages').first('n'),0);
 }finally{context.mock.timers.reset();await f.dispose();}
}
