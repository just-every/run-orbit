import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';

// The page module brings its stylesheets along; Node has no use for them.
registerHooks({resolve:(specifier,context,next)=>specifier.endsWith('.css')?{url:'data:text/javascript,',shortCircuit:true}:next(specifier,context)});

test('RECORD-008 an imported note shows every line on its record, not only the first',async()=>{
 const {timelineEntry}=await import('../../src/core/features/operator/ui/record/timeline-entries');
 const entry=timelineEntry({kind:'opportunity',recordId:'deal',contactNames:new Map(),reload:()=>{},line:{id:'1',kind:'import.note',occurredAt:'2027-01-20T16:40:00.000Z',recordedAt:'2027-01-29T09:00:00.000Z',
  actorType:'import',actorName:'Old CRM',sourceName:'csv',payload:{text:'12,480 pounds is fine until the end of February.\nDeposit half, rest before the truck leaves.'}}});
 assert.equal(entry?.title,'12,480 pounds is fine until the end of February.');
 assert.match(String(entry?.line),/Deposit half, rest before the truck leaves\./);
});
