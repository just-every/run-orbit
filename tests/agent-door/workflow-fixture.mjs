import {createHmac} from 'node:crypto';
import {graphFixture} from './graph-fixture.mjs';
import {prepareProspects} from './prospect-fixture.mjs';

/** Fresh source versions for the existing two-policy conformance registration. */
export default async function workflowFixture({request,origin,cookie,database}){
 const response=await request(new URL('/api/workflows',origin).href,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({name:'synthetic-orbit-conformance-workflow',definition:{trigger:{kind:'record_changed',recordType:'opportunity'},
   conditions:[{field:'title',operator:'equals',value:'synthetic-orbit-no-trigger'}],actions:[{kind:'set',field:'title',value:'synthetic-orbit-old-definition'}]}})});
 if(response.status!==200)throw new Error('Native workflow fixture could not be saved');
 const {workflow}=await response.json();
 const internal=await request(new URL('/api/workflows',origin).href,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({name:'Synthetic delegated timezone',definition:{trigger:{kind:'schedule',recordType:'contact',staleDays:14},
   conditions:[{field:'job_title',operator:'equals',value:'synthetic-orbit-no-trigger'}],actions:[{kind:'set',field:'timezone',value:'UTC'}]}})});
 if(!internal.ok)throw new Error('Native delegated workflow fixture could not be saved');
 const {workflow:delegated}=await internal.json();
 const native=async(path,body)=>{const response=await request(new URL('/api/v1'+path,origin).href,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(!response.ok)throw Error('Meeting follow-up fixture refused '+path+': '+response.status);return response.json();};
 const settings=await native('/settings'),stages=settings.stages.filter(stage=>stage.pipeline_id===settings.stages[0].pipeline_id).sort((a,b)=>a.position-b.position);
 const owner=settings.operators.find(person=>person.setup_owner===1),contact=await native('/records/contact',{name:'Synthetic conformance buyer',email:['synthetic-orbit-conformance',crypto.randomUUID()+'.test'].join('@')});
 const deal=await native('/records/opportunity',{title:'Synthetic conformance meeting goal',stage_id:stages[0].id,owner_id:owner.id,value_cents:0,contact_ids:[contact.id],primary_contact_id:contact.id});
 const meeting=await native(`/workbench/opportunities/${deal.id}/events`,{type:'meeting.completed',subject:'Synthetic conformance completed meeting',occurredAt:new Date().toISOString(),eventId:crypto.randomUUID(),contactId:contact.id});
 const obligation={meetingId:meeting.id,opportunityId:deal.id,contactId:contact.id,ownerId:owner.id,dueAt:new Date(Date.now()+86400000).toISOString(),goalStageId:stages[1].id,title:'Synthetic conformance follow-up',stopCondition:'Stop at the goal stage or an explicit human stop'};
 // A call another tool reports for an address nobody here has, and the deal it belongs to.
 const calendar=crypto.randomUUID(),put=await request(new URL('/api/v1/sources/'+calendar,origin).href,{method:'PUT',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name:'Synthetic calendar',enabled:true})});
 if(!put.ok)throw Error('Calendar fixture source refused: '+put.status);
 const {secret}=await put.json(),stamp=String(Math.floor(Date.now()/1000));
 const booked=JSON.stringify({eventId:crypto.randomUUID(),type:'meeting.booked',occurredAt:new Date().toISOString(),email:['synthetic-other-address',crypto.randomUUID()+'.test'].join('@'),data:{call:{id:crypto.randomUUID(),title:'Synthetic first call'}}});
 const said=await request(new URL('/api/v1/signals/'+calendar,origin).href,{method:'POST',headers:{'Content-Type':'application/json','X-Orbit-Timestamp':stamp,'X-Orbit-Signature':createHmac('sha256',secret).update(stamp+'.'+booked).digest('hex')},body:booked});
 if(said.status!==201)throw Error('Calendar fixture event refused: '+said.status);
 const caller=await native('/records/contact',{name:'Synthetic conformance caller',email:['synthetic-caller',crypto.randomUUID()+'.test'].join('@')});
 const called=await native('/records/opportunity',{title:'Synthetic conformance call',stage_id:stages[0].id,owner_id:owner.id,value_cents:0,contact_ids:[caller.id],primary_contact_id:caller.id});
 const sales={signalId:(await said.json()).id,opportunityId:called.id};
 // One email of the kind a move from another CRM brings, so the history read is exercised with correspondence in it.
 const db=await database('DB'),mail=crypto.randomUUID(),at=new Date().toISOString();
 await db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'import.email',?,?,'import','synthetic-conformance','hubspot',?)")
  .bind(mail,at,at,JSON.stringify({subject:'Synthetic earlier email',direction:'sent',text:'Synthetic earlier words.'})).run();
 await db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'contact',?)").bind(mail,contact.id).run();
 // Giving access needs an email confirmation from the last ten minutes. A whole run can take longer, so the owner confirms again for each phase.
 await db.prepare('UPDATE identity_sessions SET proof_at=? WHERE proof_at IS NOT NULL').bind(Date.now()).run();
 const graph=await graphFixture({request,origin,cookie});
 const prospects=await prepareProspects({request,origin,cookie,database},owner.id);
 return {...graph,values:{...graph.values,workflow,delegated,obligation,sales,prospects,correspondent:{id:contact.id}}};
}
