import {createHmac} from 'node:crypto';
import {cookiesOf,signInByMail} from './mailed-link.mjs';

/** Disposable verifier setup uses only the seed's supported public lifecycle. */
export default async function initialize({request,origin,email,displayName,claim,returnTo,reviewers,mail}) {
 const bootstrap=await request(new URL(claim.path,origin).href,{method:'POST',redirect:'manual',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:claim.token,displayName,returnTo})});
 if(bootstrap.status!==303)return bootstrap;
 const cookie=cookiesOf(bootstrap);
 async function native(path,body,method='POST') {
  const response=await request(new URL(path,origin).href,{method:body===undefined?'GET':method,redirect:'manual',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response.ok)throw new Error(`Native fixture lifecycle refused ${path}: HTTP ${response.status}`);
  return response.json();
 }
 await native('/api/v1/setup',{ownerName:displayName,name:'Brightwork sales',timezone:'UTC',currency:'USD',stages:'Qualified\nProposal\nDecision'});
 const inventory=await native('/api/v1/workbench');
 const company=await native('/api/v1/records/company',{name:'Door specialist fixture company'});
 const contact=await native('/api/v1/records/contact',{name:'Maya Chen',email:'maya@example.test',company_id:company.id});
 const opportunity=await native('/api/v1/records/opportunity',{title:'Door specialist fixture opportunity',stage_id:inventory.stages[0].id,value_cents:750000,company_id:company.id,contact_ids:[contact.id],primary_contact_id:contact.id});
 await native(`/api/v1/workbench/opportunities/${opportunity.id}/events`,{type:'meeting.booked',subject:'Maya booked the buyer discussion',occurredAt:new Date().toISOString(),eventId:'door-fixture-meeting',contactId:contact.id});
 const regulated=await native('/api/v1/records/opportunity',{title:'Door regulated AI fixture opportunity',stage_id:inventory.stages[0].id,value_cents:750000,company_id:company.id,contact_ids:[contact.id],primary_contact_id:contact.id});
 await native(`/api/v1/workbench/opportunities/${regulated.id}/events`,{type:'form.submitted',subject:'Synthetic regulated identifier 123-45-6789',occurredAt:new Date().toISOString(),eventId:'door-regulated-ai-evidence',contactId:contact.id});
 await native('/api/v1/capture/forward',{});
 // A website tool's signed enquiry, through the public door a real sender uses.
 const {secret}=await native('/api/v1/sources/door-website',{name:'Door website fixture',enabled:true,websiteEnquiries:true},'PUT');
 const enquiry=JSON.stringify({eventId:'door-website-enquiry',type:'form.submitted',subject:'Door website enquiry',occurredAt:new Date().toISOString(),email:'enquirer@example.test',
  data:{name:'Robin Vale',message:'Could you send the outline?',page:'/outline',consent:{text:'Please reply to me by email about this enquiry.',at:new Date().toISOString()}}});
 const time=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update(`${time}.${enquiry}`).digest('hex');
 const sent=await request(new URL('/api/v1/signals/door-website',origin).href,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','X-Orbit-Timestamp':time,'X-Orbit-Signature':signature},body:enquiry});
 if(sent.status!==201)throw new Error(`Website enquiry fixture refused: HTTP ${sent.status}`);
 await reviewers.initialize('sales-review',{cookie});
 // The claim may read and set up. The yes to an agent needs the owner themselves, so they sign in by mail as well.
 return signInByMail({request,origin,email,returnTo,mail});
}
