import {test,expect} from '@playwright/test';
import {authenticateOperator} from './operator-session.mjs';
import {request} from '../rer/operator-fixture.mjs';
import {accountReviewHistory} from '../rer/workflow-history.mjs';

for(const width of [1440,390])test(`BASE-PUBLIC-003 T099 AUTO-003 AUTO-005 AUTO-006 account review after dispatch at ${width}px`,async({page,context},info)=>{
 await page.setViewportSize({width,height:900});
 await authenticateOperator(context,{owner:true});
 await page.goto('/app/settings/pipeline',{waitUntil:'networkidle'});
 const inventory=await request(page,'/api/v1/workbench',undefined,'GET');
 const {id}=await request(page,'/api/v1/workbench/opportunities',{title:'Operator review opportunity',companyName:'Synthetic review',contactName:'Review contact',email:'review-'+Date.now()+'@example.test',stageId:inventory.stages[0].id,valueCents:450000});
 const path='/api/v1/records/opportunity/'+id;
 await request(page,path+'/entries',{kind:'meeting',text:'Previous review',durationMinutes:30,occurredAt:new Date(Date.now()-7200000).toISOString()});
 const {workflow}=await request(page,'/api/workflows',{name:'Prepare account review',definition:{trigger:{kind:'record_changed',recordType:'opportunity'},conditions:[],actions:[{kind:'set',field:'title',value:'Account review ready'}],delayMinutes:0,order:0}});
 const route='/api/workflows/'+workflow.id;
 // A retained workspace may need multiple pages of journal evidence.
 let preview=await request(page,route+'/preview',{});
 while(preview.continuation)preview=await request(page,route+'/preview',{continuation:preview.continuation});
 expect(preview).toMatchObject({complete:true,version:workflow.version});
 await request(page,route+'/activate',{previewId:preview.previewId});
 try{
  const {record}=await request(page,path,undefined,'GET');
  await request(page,path,{...record,title:'Account review candidate',custom_fields:JSON.parse(record.custom_fields_json)},'PUT');
  // Dispatch before the operator opens history, as the minute timer can do.
  await request(page,'/api/workflows/process',{});
  await page.getByRole('button',{name:'Execution history',exact:true}).click();
  await accountReviewHistory({page,directory:info.outputDir,width,workflowId:workflow.id,version:workflow.version,recordId:id});
 }finally{await request(page,route+'/pause',{});}
});
