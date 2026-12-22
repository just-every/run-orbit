/** Portable structural evidence, not an assertion of an external issuer's identity. */
export interface LineageManifest {format:'orbit-export';version:2;exportedAt:string;tables:{name:string;columns:string[];rows:number}[];parts:number;rows:number}
export interface LineageSchema {schemaObjects?:{type:'view'|'trigger';name:string;sql:string}[];name:string;columns:{name:string;type:string;notnull:number;pk:number;dflt_value:string|null}[];objects:{type:string;name:string;sql:string|null}[]}
export interface LegacyLineage {version:1;sourceManifest:LineageManifest;missingNative:('privacy_matching_contexts'|'mail_provider_conflicts')[];baselineSchema:LineageSchema[];schemaHash:string;parts:{index:number;sha256:string;rows:number}[];receiptHash:string}
export const prospectEvidenceArchiveTables=['prospect_candidates','prospect_evidence_claims'] as const;
export const reservedProspectArchiveTables=['prospect_reserved_acts','prospect_follow_up_stops'] as const;
export const zoomArchiveTables=['zoom_meetings','zoom_deliveries','zoom_plan_actions'] as const;
export const obligationArchiveTables=['follow_up_obligations','follow_up_work'] as const;
export const personalSlackArchiveTables=['slack_personal_preferences','slack_personal_notices'] as const;
export const slackArchiveTables=['slack_installation','slack_channels','slack_mappings','slack_notices','slack_actions','slack_events','slack_deletions'] as const;
export const forecastArchiveTables=['forecast_revisions','forecast_snapshots','forecast_snapshot_records','forecast_source_clock'] as const;
export const ownershipArchiveTables=['record_ownership','record_ownership_history','ownership_batches','ownership_batch_items','ownership_reconciliations'] as const;
export const formArchiveTables=['form_assignment_rotation'] as const;
export const recordMailArchiveTables=['record_mail_drafts','record_mail_outbound_messages','record_mail_draft_opt_out','record_mail_outbound_message_opt_out','record_mail_outbound_opt_out_capabilities','record_mail_context','record_mail_obligations'] as const;
export const dashboardArchiveTables=['sales_dashboards','sales_dashboard_versions','sales_dashboard_shares','sales_dashboard_defaults','sales_dashboard_schedules'] as const;
export const reportShareArchiveTables=['analytics_report_shares'] as const;
export const callingArchiveTables=['call_events','call_dial_attempts'] as const;
export const calendarWritebackArchiveTables=['calendar_writebacks','calendar_writeback_attempts'] as const;
export const savedViewArchiveTables=['record_saved_views'] as const;
export const typedFieldArchiveTables=['record_custom_fields','record_custom_field_history'] as const;
export const workflowArchiveTables=['workflow_journal_metadata','workflow_versions','workflow_events','workflow_event_snapshots','workflow_runs','workflow_steps','workflow_approvals','workflow_field_policies','workflow_record_writes','workflow_rotation'] as const;
export const costArchiveTables=['cost_entries'] as const;
export const selectedFoldTables=['access_workspaces','access_legacy_mapping','access_memberships','access_collaborators','access_role_bundles','original_operator_provisions','graph_records','graph_workspace_epochs','schema_types','analytics_definitions','analytics_snapshots','analytics_snapshot_sources','domain_events','domain_audit','content_entities','content_revisions','publication_operations','publication_targets','form_embed_origins','form_abuse_refusals','form_spam','marketing_form_submissions','consent_events',
 // Tables added after every legacy generation join this list, as form_embed_origins did: absent from v2 sources, present in v3.
 'capture_sources','capture_items','capture_proposals','pipelines','pipeline_stage_rules','sales_task_series','sales_tasks','sales_task_timeline','sales_task_notification_links','sales_task_guards','opportunity_stakeholder_roles','opportunity_buying_context','buying_context_contacts','contact_company_relationships','sending_limits','opt_out_settings','draft_opt_out','outbound_message_opt_out',...forecastArchiveTables,'outbound_opt_out_capabilities','message_library',...slackArchiveTables,...reportShareArchiveTables,...dashboardArchiveTables,...ownershipArchiveTables,...formArchiveTables,...recordMailArchiveTables,...callingArchiveTables,'call_erased_numbers',...calendarWritebackArchiveTables,'entry_privacy',...typedFieldArchiveTables,...savedViewArchiveTables,...workflowArchiveTables,...personalSlackArchiveTables,...obligationArchiveTables,...zoomArchiveTables,...prospectEvidenceArchiveTables,...reservedProspectArchiveTables,...costArchiveTables] as const;
export const knownNativeAdditions=['privacy_matching_contexts','mail_provider_conflicts'] as const;
// Historical generations may omit a whole addition. Partial additions still refuse.
export const optionalFoldGroups=[
 costArchiveTables, prospectEvidenceArchiveTables, reservedProspectArchiveTables, zoomArchiveTables,
 savedViewArchiveTables, obligationArchiveTables, personalSlackArchiveTables,
 workflowArchiveTables, typedFieldArchiveTables, ['entry_privacy'],
 calendarWritebackArchiveTables, ['call_erased_numbers'], callingArchiveTables,
 recordMailArchiveTables, formArchiveTables, ownershipArchiveTables,
 dashboardArchiveTables, reportShareArchiveTables, slackArchiveTables,
 ['message_library'], ['outbound_opt_out_capabilities'], forecastArchiveTables,
 ['sending_limits'], ['opt_out_settings','draft_opt_out','outbound_message_opt_out'],
 ['form_abuse_refusals','form_spam'], ['pipelines','pipeline_stage_rules'],
 ['sales_task_series','sales_tasks','sales_task_timeline','sales_task_notification_links','sales_task_guards'],
 ['opportunity_stakeholder_roles','opportunity_buying_context','buying_context_contacts','contact_company_relationships'],
];
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const hashPattern=/^[a-f0-9]{64}$/;
export function canonicalLineage(value:unknown):string {if(Array.isArray(value))return '['+value.map(canonicalLineage).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalLineage((value as Record<string,unknown>)[key])).join(',')+'}';return JSON.stringify(value);}
export async function lineageHash(value:unknown){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalLineage(value)));return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');}
export function validateLineage(value:unknown,target:{name:string;columns:string[]}[],validateV2:(value:unknown)=>LineageManifest):LegacyLineage {
 const r=value as LegacyLineage,fail=()=>{throw new Error('Invalid complete legacy archive lineage.');};
 if(!r||r.version!==1||!hashPattern.test(r.schemaHash)||!hashPattern.test(r.receiptHash)||!Array.isArray(r.baselineSchema)||!Array.isArray(r.parts)||!Array.isArray(r.missingNative))return fail();
 const source=validateV2(r.sourceManifest),sourceNames=new Set(source.tables.map(t=>t.name));
 const missing=knownNativeAdditions.filter(name=>!sourceNames.has(name));
 if(!missing.length||!equal(missing,r.missingNative)||source.tables.some(t=>(selectedFoldTables as readonly string[]).includes(t.name)))return fail();
 // The only source-owned legacy generations are native 0013 and 0014.
 if(!equal(missing,['mail_provider_conflicts'])&&!equal(missing,['privacy_matching_contexts','mail_provider_conflicts']))return fail();
 const contacts=source.tables.find(t=>t.name==='contacts');if(!contacts||contacts.columns.includes('contactability_revision')===missing.includes('privacy_matching_contexts'))return fail();
 if(new Set(r.baselineSchema.map(t=>t.name)).size!==source.tables.length||r.baselineSchema.length!==source.tables.length)return fail();
 for(const table of source.tables){const schema=r.baselineSchema.find(t=>t.name===table.name),bound=target.find(t=>t.name===table.name);if(!schema||!bound||!Array.isArray(schema.columns)||!equal(schema.columns.map(c=>c.name),table.columns)||!Array.isArray(schema.objects)||!schema.objects.some(o=>o.type==='table'&&o.name===table.name&&typeof o.sql==='string'))return fail();for(const c of schema.columns)if(typeof c.type!=='string'||![0,1].includes(c.notnull)||!Number.isSafeInteger(c.pk)||c.pk<0||!(c.dflt_value===null||typeof c.dflt_value==='string'))return fail();for(const o of schema.objects)if(!['table','index','trigger'].includes(o.type)||typeof o.name!=='string'||!(o.sql===null||typeof o.sql==='string'))return fail();if(schema.schemaObjects!==undefined&&(!Array.isArray(schema.schemaObjects)||new Set(schema.schemaObjects.map(o=>o.type+':'+o.name)).size!==schema.schemaObjects.length||schema.schemaObjects.some(o=>!['view','trigger'].includes(o.type)||typeof o.name!=='string'||!o.name||typeof o.sql!=='string')))return fail();const expected=table.name==='contacts'&&missing.includes('privacy_matching_contexts')?bound.columns.filter(c=>c!=='contactability_revision'):bound.columns;if(!equal(expected,table.columns))return fail();}
 const absent=new Set<string>();for(const group of optionalFoldGroups){const count=target.filter(table=>(group as readonly string[]).includes(table.name)).length;if(count!==0&&count!==group.length)return fail();if(!count)for(const name of group)absent.add(name);}
 const permitted=new Set([...sourceNames,...missing,...selectedFoldTables.filter(name=>!absent.has(name))]);if(target.length!==permitted.size||target.some(t=>!permitted.has(t.name))||new Set(target.map(t=>t.name)).size!==target.length)return fail();
 if(r.parts.length!==source.parts)return fail();let rows=0;for(const [index,part] of r.parts.entries()){if(part.index!==index||!hashPattern.test(part.sha256)||!Number.isSafeInteger(part.rows)||part.rows<1||part.rows>1000)return fail();rows+=part.rows;if(!Number.isSafeInteger(rows))return fail();}if(rows!==source.rows)return fail();return r;
}
export async function validateLineageHashes(receipt:LegacyLineage){const {receiptHash,...body}=receipt;if(await lineageHash(receipt.baselineSchema)!==receipt.schemaHash||await lineageHash(body)!==receiptHash)throw new Error('Legacy archive lineage hashes do not match.');}
