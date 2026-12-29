import {readFile,writeFile} from 'node:fs/promises';
import {orbitTools,orbitResources} from '../src/core/features/agent-door';
import {orbitNotTools} from '../src/core/features/agent-door/not-tools';
import {withdrawName} from '../src/base/modules/agent-door/conformance/tool-name.mjs';
import type {PlatformBindings} from '../src/core/platform/assets';
const bindings={AUTH_ORIGIN:'https://orbit.example.invalid'} as PlatformBindings;
const resources=orbitResources(bindings).sort((a,b)=>a.uriTemplate.localeCompare(b.uriTemplate));
const registered=orbitTools(bindings),builtin={name:'orbit.events.list',scope:'events:read',readOnly:true,classes:['standard'],clauses:['BASE-AGENT-010']};
const tools=[...registered,builtin].map((tool)=>{const {name,scope,readOnly,classes,clauses}=tool;return {name,scope,readOnly,classes,clauses,...('authority' in tool&&tool.authority==='none'?{authority:tool.authority,effect:tool.effect,inputSchema:tool.inputSchema}:{})};}).sort((a,b)=>a.name.localeCompare(b.name));
const from=(id:string,pointer:string)=>({$from:id,pointer});
const std=[{class:'standard',facts:{measure:1}}];
const sensitive=[...std,{class:'sensitive',facts:{kind:'protected_crm_fields',measure:1}}];
const journey:any[]=[];
const step=(id:string,tool:string,args:object,expect:object[]=std)=>journey.push({id,tool:`orbit.${tool}`,args,expect,inject:{confirmed:true,confirmExternal:true,classes:['standard'],policy:'autonomous'}});
step('start','start.read',{});
step('pipelines','pipelines.list',{});
step('fixture','records.list',{kind:'opportunity',query:'Door specialist fixture opportunity',limit:1});
step('fixture_contact','records.list',{kind:'contact',query:'Maya Chen',limit:1});
step('public_company','records.create',{kind:'company',record:{name:'Brightwork public seller context'}});
journey.find(item=>item.id==='public_company').resource={uriTemplate:'orbit://records/{kind}/{id}',state:{ref:{id:from('public_company','/id')},kind:'company',fields:{name:'Brightwork public seller context'}}};
step('public_read','records.read',{kind:'company',id:from('public_company','/id')});
step('public_update','records.update',{kind:'company',id:from('public_company','/id'),fields:{name:'Brightwork public seller context updated'},expected_revision:from('public_read','/ref/revision')});
journey.find(item=>item.id==='public_update').target={kind:'company',id:from('public_company','/id')};
step('contact','records.create',{kind:'contact',record:{name:'Elliot Carter',company_id:from('public_company','/id')}});
step('opportunity','records.create',{kind:'opportunity',record:{title:'Brightwork Team plan',stage_id:from('pipelines','/pipelines/0/stages/0/id'),value_cents:750000,company_id:from('public_company','/id'),contact_ids:[from('contact','/id')],primary_contact_id:from('contact','/id')}});
// Each variant adds a stage to the fixture pipeline and deletes that empty stage again.
const pipelineStages=(id:string)=>[0,1,2].map(index=>({id:from(id,`/pipelines/0/stages/${index}/id`),name:from(id,`/pipelines/0/stages/${index}/name`),
 probability:from(id,`/pipelines/0/stages/${index}/probability`),required_fields:from(id,`/pipelines/0/stages/${index}/required_fields`),
 stale_interval_days:from(id,`/pipelines/0/stages/${index}/stale_interval_days`)}));
const pipelineTarget={id:from('pipelines','/pipelines/0/id'),name:from('pipelines','/pipelines/0/name')};
step('save_pipeline','pipelines.save',{...pipelineTarget,revision:from('pipelines','/pipelines/0/revision'),stages:[...pipelineStages('pipelines'),{name:'Agreed scope',probability:60}]});
step('change_pipeline','pipelines.save',{...pipelineTarget,revision:from('save_pipeline','/revision'),stages:pipelineStages('pipelines')},[...std,{class:'destructive',facts:{measure:1}}]);
for(const id of ['save_pipeline','change_pipeline']){
 const item=journey.find(item=>item.id===id);
 item.target={kind:'pipeline',id:pipelineTarget.id};
 delete item.inject;
}
step('history','records.history',{kind:'opportunity',id:from('opportunity','/id')});
step('history_correspondence','records.history',{kind:'contact',id:{$fixture:'correspondent',pointer:'/id'}},
 [...std,{class:'sensitive',facts:{kind:'customer_correspondence',measure:1}}]);
step('task','tasks.create',{kind:'opportunity',id:from('opportunity','/id'),title:'Call about the saved plan',due_at:'2027-01-15T09:00:00Z',owner_id:null});
step('task_list','tasks.list',{include_finished:true});
step('task_done','tasks.update',{id:from('task','/id'),status:'completed',expected_revision:from('task','/revision')});
journey.find(item=>item.id==='task_done').target={kind:'opportunity',id:from('opportunity','/id')};
step('protected_company','records.create',{kind:'company',record:{name:'Protected seller context',custom_fields:{private_note:'Protected internal buyer context'}}});
step('protected_read','records.read',{kind:'company',id:from('protected_company','/id')},sensitive);
step('protected_list','records.list',{kind:'company',query:'Protected seller context',limit:1},sensitive);
step('signals','signals.list',{opportunity_id:from('fixture','/items/0/ref/id')});
step('reply_page','signals.list',{opportunity_id:from('fixture','/items/0/ref/id'),contact_id:from('fixture_contact','/items/0/ref/id'),
 asOf:from('signals','/signals/0/received_at'),limit:1});
step('signal','signals.read',{id:from('signals','/signals/0/id')});
step('signal_cutoff','signals.read',{id:from('signals','/signals/0/id'),asOf:from('signals','/signals/0/received_at')});
step('signal_correspondence','signals.read',{id:from('signals','/signals/0/id'),reply_opportunity_id:from('fixture','/items/0/ref/id')},
 [...std,{class:'sensitive',facts:{kind:'customer_correspondence',measure:1}}]);
step('waiting','waiting.list',{limit:1});
step('sales','sales.list',{limit:1});
step('sales_join','sales.join',{signal_id:{$fixture:'sales',pointer:'/signalId'},opportunity_id:{$fixture:'sales',pointer:'/opportunityId'}});
journey.at(-1).target={kind:'opportunity',id:{$fixture:'sales',pointer:'/opportunityId'}};
delete journey.at(-1).inject;
step('enquiries','enquiries.list',{limit:1});
step('enquiry','enquiries.read',{id:from('enquiries','/enquiries/0/id')},[...std,{class:'sensitive',facts:{kind:'customer_correspondence',measure:1}}]);
step('meeting','meetings.read',{id:from('signals','/signals/0/id')});
step('brief','briefs.read',{});
step('risks','risks.read',{id:from('opportunity','/id')});
step('sources','sources.read',{});
step('capture_address','capture.address_read',{});
step('rotate_address','capture.address_rotate',{source_revision:from('capture_address','/revision')},[{class:'security',facts:{measure:1,setting:'private_capture_address',provider:'orbit'}}]);
delete journey.find(item=>item.id==='rotate_address').inject;
journey.find(item=>item.id==='rotate_address').target={kind:'capture_source',id:'capture-forward'};
step('proposal_record','proposals.record',{opportunity_id:from('fixture','/items/0/ref/id'),source:'Synthetic proposal tool',proposal_id:'synthetic-proposal-001',revision:1,status:'sent',
 occurred_at:'2025-12-01T00:00:00Z',title:'Brightwork Team plan',buyer_email:from('fixture_contact','/items/0/fields/email'),amount_minor:750000,currency:'USD'});
journey.at(-1).target={kind:'opportunity',id:from('fixture','/items/0/ref/id')};
step('meeting_record','meetings.record',{opportunity_id:from('fixture','/items/0/ref/id'),source:'Synthetic booking tool',event_id:'synthetic-event-001',booking_id:'synthetic-booking-001',status:'booked',
 occurred_at:'2025-12-01T00:00:00Z',starts_at:'2025-12-03T17:00:00Z',title:'First call',invitee_email:from('fixture_contact','/items/0/fields/email')});
 journey.at(-1).target={kind:'opportunity',id:from('fixture','/items/0/ref/id')};
step('payment_record','payments.record',{opportunity_id:from('fixture','/items/0/ref/id'),source:'Synthetic bank statement',reference:'synthetic-payment-001',amount_minor:907500,currency:'USD',paid_at:'2025-12-01T00:00:00Z',bill:'synthetic-bill-001'});
journey.at(-1).target={kind:'opportunity',id:from('fixture','/items/0/ref/id')};
step('refund_record','refunds.record',{opportunity_id:from('fixture','/items/0/ref/id'),source:'Synthetic payment tool',reference:'synthetic-refund-001',amount_minor:2500,currency:'USD',refunded_at:'2025-12-01T00:00:00Z'});
journey.at(-1).target={kind:'opportunity',id:from('fixture','/items/0/ref/id')};
step('record_refusal','contacts.record_refusal',{email:'left-alone@brightwork.example.test',source:'Synthetic phone call'});
step('stops_take','stops.take',{stops:[{email:'left-elsewhere@brightwork.example.test',at:'2025-11-30',said_to:'Synthetic newsletter, the stop link'}]});
step('stops_read','stops.read',{});
step('proposal_list','proposals.list',{opportunity_id:from('fixture','/items/0/ref/id')});
step('handoff','handoffs.read',{opportunity_id:from('opportunity','/id'),id:from('opportunity','/id')});
step('save_handoff','handoffs.upsert',{target:from('handoff','/target'),source_revision:from('handoff','/revision'),audience_revision:from('handoff','/audienceRevision'),content:{title:'Prepare buyer follow-up',description:'Use current source evidence; this is an internal handoff.',assigneeId:{$sponsor:'id'},dueAt:null,status:'open'}});
step('ai_preview','assistance.preview',{opportunity_id:from('fixture','/items/0/ref/id'),feature:'draft'});
step('ai_generate','assistance.generate',{opportunity_id:from('fixture','/items/0/ref/id'),feature:'draft',source_revision:from('ai_preview','/revision'),expected_revision:from('ai_preview','/revision')},[{class:'external',facts:{measure:1,counterparty:'known',provider:'openai'}}]);
journey.find(item=>item.id==='ai_generate').target={kind:'opportunity',id:from('fixture','/items/0/ref/id')};
// Exact source revisions are refreshed by the native journey for fresh variants.
delete journey.find(item=>item.id==='ai_generate').inject;
step('regulated_ai_fixture','records.list',{kind:'opportunity',query:'Door regulated AI fixture opportunity',limit:1});
step('regulated_ai_preview','assistance.preview',{opportunity_id:from('regulated_ai_fixture','/items/0/ref/id'),feature:'draft'},[...std,{class:'sensitive',facts:{kind:'regulated_identifiers',measure:1}}]);
step('regulated_ai_generate','assistance.generate',{opportunity_id:from('regulated_ai_fixture','/items/0/ref/id'),feature:'draft',source_revision:from('regulated_ai_preview','/revision'),expected_revision:from('regulated_ai_preview','/revision')},[{class:'external',facts:{measure:1,counterparty:'known',provider:'openai'}},{class:'sensitive',facts:{kind:'regulated_identifiers',measure:1}}]);
journey.find(item=>item.id==='regulated_ai_generate').target={kind:'opportunity',id:from('regulated_ai_fixture','/items/0/ref/id')};
delete journey.find(item=>item.id==='regulated_ai_generate').inject;
step('draft','drafts.create',{kind:'opportunity',id:from('fixture','/items/0/ref/id'),contact_id:from('fixture_contact','/items/0/ref/id'),subject:'Brightwork next steps',body:'Maya, here is the saved proposal outline.'});
step('draft_read','drafts.read',{id:from('draft','/id')});
step('draft_update','drafts.update',{id:from('draft','/id'),recipient_email:from('fixture_contact','/items/0/fields/email'),subject:'Brightwork next steps',body:'Maya, here is the revised saved proposal outline.',expected_revision:from('draft_read','/draft/revision')});
step('draft_discard','drafts.discard',{id:from('draft','/id'),revision:from('draft_update','/draft/revision')},[{class:'destructive',facts:{measure:1}}]);
delete journey.find(item=>item.id==='draft_discard').inject;
journey.find(item=>item.id==='draft_discard').target={kind:'draft',id:from('draft','/id')};
step('definition','reports.update',{definition:{name:'Seller opportunities',description:'Count native opportunities, without causal revenue claims.',aggregation:'count',unit:'opportunities',sourceTypes:['opportunity'],sourceOperation:'graph.read',sourceFields:[],currency:null,missingPolicy:'incomplete',lateArrival:'recompute',attributionModel:'none',attributionWindowDays:30}});
step('report_list','reports.list',{});
step('report_preview','reports.preview',{id:from('definition','/id'),version:1,from:'2026-01-01T00:00:00Z',through:'2027-01-01T00:00:00Z'});
step('report_snapshot','reports.compute',{id:from('definition','/id'),version:1,from:'2026-01-01T00:00:00Z',through:'2027-01-01T00:00:00Z',review_hash:from('report_preview','/reviewHash')});
step('report_read','reports.read',{id:from('report_snapshot','/id')});
step('report_deletion_preview','reports.deletion_preview',{id:from('definition','/id')});
step('report_delete','reports.delete',{id:from('definition','/id'),review_hash:from('report_deletion_preview','/revision'),expected_revision:from('report_deletion_preview','/revision')},[{class:'destructive',facts:{measure:2}}]);
// Deletion consumes its preview rows. The managed-owner journey proves ignored
// caller facts and replay without re-reading a report that no longer exists.
delete journey.find(item=>item.id==='report_delete').inject;
journey.find(item=>item.id==='report_delete').target={kind:'report',id:from('definition','/id')};
step('spend','costs.record',{kind:'spend',source:'Door fixture directory',incurredOn:'2026-01-05',amountCents:120000});
step('spend_correction','costs.correct',{id:from('spend','/entry/id'),amountCents:12000,reason:'The invoice says 120.00.',expected_revision:from('spend','/entry/revision')});
journey.find(item=>item.id==='spend_correction').target={kind:'cost_entry',id:from('spend','/entry/id')};
step('cost_list','costs.list',{id:from('spend','/entry/id')});
step('source_results','sources.results',{from:'2026-01-05',through:'2026-01-11'});
step('source_deals','sources.deals',{unattributed:true,limit:1});
step('forecast','forecasts.read',{opportunity_id:from('opportunity','/id')});
step('protected_opportunity','records.create',{kind:'opportunity',record:{title:'Protected native forecast',stage_id:from('fixture','/items/0/fields/stage_id'),value_cents:750000,custom_fields:{private_amount:1200}}});
step('protected_forecast','forecasts.read',{opportunity_id:from('protected_opportunity','/id')},sensitive);
step('protected_definition','reports.update',{definition:{name:'Protected native amount',description:'A native sum over protected CRM data.',aggregation:'count',unit:'opportunities',sourceTypes:['opportunity'],sourceOperation:'graph.read',sourceFields:['custom_fields_json'],groupBy:'custom_fields_json',filters:{id:from('protected_opportunity','/id')},currency:null,missingPolicy:'incomplete',lateArrival:'recompute',attributionModel:'none',attributionWindowDays:30}});
step('protected_preview','reports.preview',{id:from('protected_definition','/id'),version:1,from:'2026-01-01T00:00:00Z',through:'2027-01-01T00:00:00Z'},sensitive);
step('protected_snapshot','reports.compute',{id:from('protected_definition','/id'),version:1,from:'2026-01-01T00:00:00Z',through:'2027-01-01T00:00:00Z',review_hash:from('protected_preview','/reviewHash')},sensitive);
step('protected_report','reports.read',{id:from('protected_snapshot','/id')},sensitive);
step('forecast_update','forecasts.update',{id:from('opportunity','/id'),forecast:{probability:40,category:'pipeline',closeDate:null,schedules:[],reason:'CRM estimate from current buyer evidence'}});
step('closing_deal','records.create',{kind:'opportunity',record:{title:'Deal the customer declined',stage_id:from('fixture','/items/0/fields/stage_id'),value_cents:750000}});
step('closing_read','records.read',{kind:'opportunity',id:from('closing_deal','/id')});
step('deal_closed','opp.lifecycle',{id:from('closing_deal','/id'),state:'lost',reason:'Signed with another supplier',expected_revision:from('closing_read','/ref/revision')});
journey.find(item=>item.id==='deal_closed').target={kind:'opportunity',id:from('closing_deal','/id')};
step('active_workflows','workflows.list',{});
step('save_workflow_draft','workflows.save_draft',{id:{$fixture:'workflow',pointer:'/id'},source_version:{$fixture:'workflow',pointer:'/version'},name:'synthetic-orbit-conformance-draft',definition:{trigger:{kind:'schedule',recordType:'opportunity',staleDays:14},conditions:[{field:'title',operator:'equals',value:'synthetic-orbit-no-trigger'}],actions:[{kind:'set',field:'title',value:'synthetic-orbit-draft-only'}]}});
journey.find(item=>item.id==='save_workflow_draft').target={kind:'workflow',id:{$fixture:'workflow',pointer:'/id'}};
const delegated={id:{$fixture:'delegated',pointer:'/id'},version:{$fixture:'delegated',pointer:'/version'}};
const liveWorkflow=[{class:'live',facts:{measure:1,service:'workflows'}}];
step('workflow_drafts','workflows.drafts',{});
step('preview_workflow','workflows.preview',delegated);
const reviewed={...delegated,preview_id:from('preview_workflow','/previewId')};
step('recheck_workflow','workflows.recheck',reviewed);
step('activate_workflow','workflows.activate',{...reviewed,recheck_id:from('recheck_workflow','/recheck_id')},liveWorkflow);
step('pause_workflow','workflows.pause',{...delegated,activation_id:from('activate_workflow','/activation_id')},liveWorkflow);
for(const id of ['preview_workflow','activate_workflow','pause_workflow']){
 journey.find(item=>item.id===id).target={kind:'workflow',id:delegated.id};
}
step('accept_meeting_obligation','obligations.accept',Object.fromEntries(['meetingId','opportunityId','contactId','ownerId','dueAt','goalStageId','title','stopCondition'].map(name=>[name,{$fixture:'obligation',pointer:'/'+name}])));
journey.find(item=>item.id==='accept_meeting_obligation').target={kind:'opportunity',id:{$fixture:'obligation',pointer:'/opportunityId'}};

step('graph_proposals','graph.propose',{$fixture:'graph',pointer:''});
journey.find(item=>item.id==='graph_proposals').args={company_id:{$fixture:'graph',pointer:'/company_id'},signal_id:{$fixture:'graph',pointer:'/signal_id'},job_change:{$fixture:'graph',pointer:'/job_change'},close_date:{$fixture:'graph',pointer:'/close_date'},question:{$fixture:'graph',pointer:'/question'}};
journey.find(item=>item.id==='graph_proposals').client='graph';
const prospect=(pointer:string)=>({$fixture:'prospects',pointer});
const emailProspect=(field:string)=>prospect('/email/'+field);
const phoneProspect=(field:string)=>prospect('/phone/'+field);
const companyId=emailProspect('companyId');
step('prospect_selection','prospects.select',{companyId,contactId:emailProspect('contactId'),opportunityId:emailProspect('opportunityId'),expectedRevision:0});
journey.find(item=>item.id==='prospect_selection').target={kind:'company',id:companyId};
step('prospect_add','prospects.add',{source:{name:'Synthetic conformance list',kind:'pasted',asOf:'2025-12-01T00:00:00Z'},leads:[{
 deliveryKey:'supply-001',company:{name:'Synthetic lead supply company',domain:'lead-supply.example.invalid'},person:{name:'Synthetic lead',email:'lead@lead-supply.example.invalid'},
 fit:{value:'fit',reason:'Synthetic conformance lead.'},eligibility:{value:'supports',basis:'Synthetic published business address.'}}]});
delete journey.find(item=>item.id==='prospect_add').inject;
step('prospect_delivery','prospects.read_delivery',{sourceName:'Synthetic conformance list',deliveryKey:'supply-001'});
step('prospect_list','prospects.list',{});
step('prospect_reach','prospects.list',{supplyFrom:'2025-10-01T00:00:00Z',supplyTo:'2025-11-01T00:00:00Z',
 supplyReach:{asOf:'2025-12-01T00:00:00Z'},limit:1},
 [...std,{class:'sensitive',facts:{kind:'customer_correspondence',measure:0}}]);
step('switch_on_load','switch_on.load_sends',{name:'Synthetic script export',csv:'to,sent_at,subject\nlead@lead-supply.example.invalid,2025-11-20T09:00:00Z,Synthetic earlier email\n'});
step('switch_on_propose','switch_on.propose',{proposals:[{email:'lead@lead-supply.example.invalid',step:'First email',sendAt:'2025-12-02T09:00:00Z',subject:'Synthetic proposal',body:'Synthetic proposed email.'}],needs:['Confirm the synthetic sender.']});
for(const id of ['switch_on_load','switch_on_propose'])delete journey.find(item=>item.id===id).inject;
step('switch_on_read','switch_on.read',{emails:['lead@lead-supply.example.invalid']});
step('switch_on_replay','switch_on.replay',{from:'2025-11-01T00:00:00Z',to:'2025-12-01T00:00:00Z'});
step('prospect_claim','prospects.record_claim',{companyId,expectedRevision:from('prospect_selection','/revision'),
 dimension:'email_eligibility',value:'supports',source:{kind:'signal',id:emailProspect('signalId'),link:'contact',basis:'observed'},expiresAt:prospect('/expiresAt')});
journey.find(item=>item.id==='prospect_claim').target={kind:'company',id:companyId};
step('prospect_withdraw','prospects.withdraw_claim',{companyId,claimId:from('prospect_claim','/claimId'),expectedRevision:from('prospect_claim','/revision')});
journey.find(item=>item.id==='prospect_withdraw').target={kind:'company',id:companyId};
for(const id of ['prospect_selection','prospect_claim','prospect_withdraw'])delete journey.find(item=>item.id===id).inject;
step('prospect_draft','drafts.create',{kind:'opportunity',id:emailProspect('opportunityId'),contact_id:emailProspect('contactId'),
 subject:'Your reporting enquiry',body:'Here are the reporting options you asked about.'});
step('prospect_draft_read','drafts.read',{id:from('prospect_draft','/id')});
step('prospect_email','prospects.contact',{id:from('prospect_draft','/id'),revision:from('prospect_draft_read','/draft/revision'),evidence_id:emailProspect('signalId')},
 [{class:'external',facts:{measure:1,counterparty:'new'}}]);
journey.find(item=>item.id==='prospect_email').target={kind:'contact',id:emailProspect('contactId')};
delete journey.find(item=>item.id==='prospect_email').inject;
step('prospect_mail','drafts.read',{opportunity_id:emailProspect('opportunityId'),contact_id:emailProspect('contactId')});
step('prospect_mail_cutoff','drafts.read',{opportunity_id:emailProspect('opportunityId'),contact_id:emailProspect('contactId'),asOf:'2025-12-01T00:00:00Z'});
step('prospect_mail_text','drafts.read',{opportunity_id:emailProspect('opportunityId'),message_id:from('prospect_email','/id')},
 [...std,{class:'sensitive',facts:{kind:'customer_correspondence',measure:1}}]);
step('conversation_draft','drafts.create',{kind:'opportunity',id:emailProspect('opportunityId'),contact_id:emailProspect('contactId'),
 subject:'Reporting options',body:'Would a sample report help?'});
step('conversation_review','drafts.read',{id:from('conversation_draft','/id')});
step('conversation_follow_up','prospects.continue',{id:from('conversation_draft','/id'),revision:from('conversation_review','/draft/revision'),
 opportunity_id:emailProspect('opportunityId'),contact_id:emailProspect('contactId'),message_id:from('prospect_email','/id'),
 evidence_id:emailProspect('signalId'),reply_signal_id:null},[{class:'external',facts:{measure:1,counterparty:'known'}}]);
journey.at(-1).target={kind:'contact',id:emailProspect('contactId')};
delete journey.at(-1).inject;
// A temporary return stops nobody, so later variants can still write to the fixture person.
step('email_returned','outreach.record_returned',{message_id:from('prospect_email','/id'),email:from('prospect_draft_read','/draft/recipientEmail'),status:'4.2.2',reason:'Synthetic mailbox full'});
step('prospect_callback','prospects.prepare_callback',{opportunity_id:phoneProspect('opportunityId'),handoff_id:phoneProspect('handoffId'),
 contact_id:phoneProspect('contactId'),evidence_id:phoneProspect('signalId'),destination:phoneProspect('destination'),opener:'You asked about reporting.'},
 [{class:'gated',facts:{measure:1,provider:'twilio',step:'live callback'}}]);
journey.find(item=>item.id==='prospect_callback').target={kind:'opportunity',id:phoneProspect('opportunityId')};
delete journey.find(item=>item.id==='prospect_callback').inject;
step('prospect_callback_status','prospects.callback_status',{opportunity_id:phoneProspect('opportunityId'),handoff_id:phoneProspect('handoffId')});
step('form_create','forms.create',{
 form:{title:'Enquiry',fields:[{id:'email',label:'Email',required:true}],consentWording:null,createOpportunity:false},
 landing:{title:'Sales enquiry',heading:'Get in touch',paragraphs:['Ask the team a question.']}});
step('form_list','forms.list',{});
const formId=from('form_create','/id'),operationId=from('form_compile','/operationId');
const capture={maxRecords:null,expiresAt:null};
step('form_compile','forms.compile',{formId,revision:from('form_create','/revision'),reviewedHash:from('form_create','/hash'),slug:'synthetic-conformance',...capture});
journey.at(-1).target={kind:'form',id:formId};
step('form_publications','forms.publications',{formId});
step('form_inspect','forms.inspect',{operationId});
const liveForm={class:'live',facts:{measure:1,service:'public_forms'}};
step('form_publish','forms.publish',{operationId,authorityId:from('form_inspect','/authorityId'),state:from('form_inspect','/state'),
 artifactHash:from('form_inspect','/hash'),formRevision:from('form_inspect','/formRevision'),capture},
 [{class:'external',facts:{measure:1,counterparty:'public'}},liveForm]);
step('form_submissions','forms.submissions',{formId});
step('form_cohort','forms.submissions',{formId,limit:1,cohort:{
 from:'2025-10-01T00:00:00Z',to:'2025-11-01T00:00:00Z',asOf:'2025-12-01T00:00:00Z'}});
step('form_withdraw','forms.withdraw',{operationId,authorityId:from('form_publish','/authorityId')},[liveForm]);
for(const id of ['form_publish','form_withdraw']){
 const item=journey.find(item=>item.id===id);
 item.target={kind:'publication',id:operationId};
 delete item.inject;
}
step('import_setup','imports.setup',{});
step('import_plan','imports.plan',{vendor:'csv',account:'Synthetic conformance import',files:[{kind:'contact',name:'people.csv',csv:'email,name\nmoved@brightwork.example.test,Synthetic moved contact',mapping:{email:'email',name:'name'}}]});
step('import_apply','imports.apply',{id:from('import_plan','/id'),fingerprint:from('import_plan','/fingerprint')});
step('import_read','imports.read',{id:from('import_plan','/id')});
step('import_undo','imports.undo',{id:from('import_plan','/id')},[{class:'destructive',facts:{measure:2}}]);
step('import_undo_rest','imports.undo',{id:from('import_plan','/id')});
for(const id of ['import_apply','import_undo','import_undo_rest'])delete journey.find(item=>item.id===id).inject;
step('witness','operations.read',{});
step('events','events.list',{limit:200});
const surface={schema:'rer-agent-surface/1',seed:'orbit',specialist:'sales rep',tools,resources:orbitResources(bindings).map(item=>item.uriTemplate).sort(),notTools:orbitNotTools(),witness:{tool:'orbit.operations.read',args:{}},escalations:[],journey,verification:{network:{module:'tests/agent-door/ai-network.mjs',origins:['https://api.openai.com']},fixtures:{module:'tests/agent-door/workflow-fixture.mjs'},owner:{bindings:{OPENAI_API_KEY:{module:'tests/agent-door/ai-binding.mjs'},AI_MODEL:{module:'tests/agent-door/ai-binding.mjs'},AI_INPUT_COST_PER_MILLION:{module:'tests/agent-door/ai-rate.mjs'},AI_OUTPUT_COST_PER_MILLION:{module:'tests/agent-door/ai-rate.mjs'},RER_MANAGEMENT_ORIGIN:'issuer',RER_INSTALLATION_ID:'installationId',MAIL_FROM:'email',MAIL_REPLY_TO:'email',SENDGRID_UNSUBSCRIBE_GROUP_ID:{module:'tests/agent-door/mail-group.mjs'},ORBIT_ENCRYPTION_KEY:{module:'tests/agent-door/capture-encryption.mjs'},CAPTURE_MAIL_ADDRESS:{module:'tests/agent-door/capture-mailbox.mjs'}},initializer:'tests/agent-door/initialize-owner.mjs'},journey:'tests/agent-door/native-journey.mjs',replayAdmission:{prepare:['public_company','public_read','public_update']},reviewers:[{label:'sales-review',email:'jamie-review@example.test',initializer:'tests/agent-door/initialize-reviewer.mjs'}]}};
const encoded=JSON.stringify(surface,null,2)+'\n';
if(process.argv.includes('--check')) {if(await readFile('agent-surface.json','utf8')!==encoded)throw new Error('Agent surface drift: run pnpm exec tsx scripts/agent-surface.ts');}
else await writeFile('agent-surface.json',encoded);
console.log(`Agent surface: ${tools.length} tools, ${surface.resources.length} resources, ${journey.length} native journey steps`);

const docPath='docs/AGENT-DOOR.md', doc=await readFile(docPath,'utf8');
// The door adds withdrawal beside visible writes. It has no independent grant or native journey.
const inventory=[...tools,{name:withdrawName(surface.seed),scope:'',classes:[]}].sort((a,b)=>a.name.localeCompare(b.name));
const table=['| Tool | Scope | Possible classes |','| --- | --- | --- |',...inventory.map(tool=>
 `| \`${tool.name}\` | ${tool.scope ? `\`${tool.scope}\`` : '—'} | ${tool.classes.join(', ') || '—'} |`)].join('\n');
const resourceTable=['| Resource template | Name | Scope |','| --- | --- | --- |',...resources.map(resource=>`| \`${resource.uriTemplate}\` | ${resource.name} | \`${resource.scope??'none'}\` |`)].join('\n');
const docStart=doc.indexOf('## Current tool inventory'),docEnd=doc.indexOf('## Records and retained outcomes');
if(docStart<0||docEnd<=docStart)throw new Error('Agent docs inventory boundaries are missing');
const notToolTable=['| Core clause | Reason | Non-tool part |','| --- | --- | --- |',...surface.notTools.map(item=>`| ${item.clauses.map(clause=>`\`${clause}\``).join(', ')} | ${item.reason} | ${item.description} |`)].join('\n');
const expectedDoc=doc.slice(0,docStart)+'## Current tool inventory\n\n'+table+'\n\n## Current resource template inventory\n\n'+resourceTable+'\n\n## Declared non-tool parts\n\nThese are the contract’s existing exceptions, not a completed Core coverage map.\nRisk never supplies a non-tool reason. Settings actions, server-side mobile jobs\nand gated provider handoffs remain eligible for future tools. DATA-001 export\nand restore jobs have no blanket import-door exemption and remain unimplemented\nby this registry. These declarations grant no authority or provider effect.\n\n'+notToolTable+'\n\n'+doc.slice(docEnd);
if(process.argv.includes('--check')) {if(doc!==expectedDoc)throw new Error('Agent docs inventory drift: regenerate scripts/agent-surface.ts');}
else await writeFile(docPath,expectedDoc);
