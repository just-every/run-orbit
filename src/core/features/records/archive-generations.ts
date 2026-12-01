import {preDraftRecipientsCatalog} from '../drafts/archive';
import {preMailboxCatalog} from '../outreach/mailbox/archive';
import {preObligationCatalog} from '../obligations/archive';
import {preCallFailureCatalog} from '../calls/archive';
import {preTypedWorkflowCatalog} from '../workflows/archive';
import {leadArchiveTables,sequenceArchiveTables,quoteArchiveTables,companyContactOwnerArchiveTables,zoomArchiveTables,savedViewArchiveTables,personalSlackArchiveTables,callingArchiveTables,calendarWritebackArchiveTables,typedFieldArchiveTables,workflowArchiveTables} from '../../shared/archive-lineage';
import type {FoldArchiveTable} from './archive-fold-catalog';
import type {SchemaObjectTable} from './archive-schema-objects';
import {preCaptureMailRuleCatalog,preGraphProposalCatalog} from '../capture/archive';
import {preRecordMailCatalog} from '../outreach/record-mail-archive';
import {preFormAssignmentCatalog} from '../forms/archive';
import {preOwnershipCatalog} from '../ownership/archive';
import {preDashboardCatalog} from '../dashboards/archive';
import {preSlackCatalog} from '../slack/archive';
import {preReportShareCatalog} from '../analytics/archive-compatibility';
import {preForecastCatalog} from './forecast-archive-compatibility';
import {preLibraryCatalog} from './library-archive-compatibility';
import type {ArchiveTable} from './archive-schema';
import {prePipelineCatalog} from '../pipelines/archive-compatibility';
import {preRelationshipCatalog} from '../relationships/archive-compatibility';
import {preTaskCatalog} from '../tasks/archive-compatibility';
import {preSourceRemovalCatalog} from '../ingestion/archive';
export const formAbuseArchiveTables=['form_abuse_refusals','form_spam'] as const;
export const preFormAbuseCatalog=(catalog:ArchiveTable[])=>catalog.filter(table=>!(formAbuseArchiveTables as readonly string[]).includes(table.name));
export const optOutArchiveTables=['opt_out_settings','draft_opt_out','outbound_message_opt_out'] as const;
export const preOptOutCatalog=(catalog:ArchiveTable[])=>catalog.filter(table=>!(optOutArchiveTables as readonly string[]).includes(table.name));
export const preSendingCapacityCatalog=(catalog:ArchiveTable[])=>catalog.filter(table=>table.name!=='sending_limits');
export const preOptOutCapabilityCatalog=(catalog:ArchiveTable[])=>catalog.filter(table=>table.name!=='outbound_opt_out_capabilities');
const companyOwnerReviewTriggers=['contact','owner'].flatMap(subject=>
 ['insert','update','delete'].map(operation=>`company_contact_owner_review_${subject}_${operation}`));
const preCompanyOwnerReviewCatalog=(catalog:ArchiveTable[])=>beforeSlice(catalog,['company_contact_owner_review_clocks'],companyOwnerReviewTriggers);
/** Remove the exact rule objects when matching archives from before 0094. */
function preCompanyContactOwnerCatalog(catalog:ArchiveTable[]){
 const triggers=['company_contact_owner_insert','company_contact_owner_update','company_contact_primary_insert','company_contact_primary_update'];
 return beforeSlice(preCompanyOwnerReviewCatalog(catalog),companyContactOwnerArchiveTables,triggers).map((table:SchemaObjectTable)=>table.schemaObjects?
  {...table,schemaObjects:table.schemaObjects.filter(object=>!['company_contact_owner_apply','company_contact_owner_changes'].includes(object.name))}:table);
}
export const preQuoteCatalog=(catalog:ArchiveTable[])=>beforeSlice(preDraftRecipientsCatalog(preCompanyContactOwnerCatalog(catalog)),quoteArchiveTables);
/** Migration 0092 changes notification insertion only; earlier archives omit later feature data and retain
 * the same table/column inventory with their exact prior notification triggers. */
export const preFormSubmissionNotificationCatalog=(catalog:ArchiveTable[])=>beforeSlice(preQuoteCatalog(catalog),[...leadArchiveTables,...sequenceArchiveTables],['notification_skip_form_now']);
/** Migration 0079 changes notification insertion only; earlier archives omit later Zoom and saved views and retain
 * their exact trigger inventory. Runtime-control fences are never archived. */
export const preDirectNotificationCatalog=(catalog:ArchiveTable[])=>beforeSlice(preGraphProposalCatalog(preMailboxCatalog(preObligationCatalog(preFormSubmissionNotificationCatalog(catalog)))),[...zoomArchiveTables,...savedViewArchiveTables],['notification_skip_direct_actor']);
/** Reconstruct only exact native additions; owner tables and objects remain bound. */
function beforeSlice(catalog:ArchiveTable[],tables:readonly string[],triggers:readonly string[]=[]){return catalog.filter(table=>!tables.includes(table.name)).map(table=>{const objects=(table as FoldArchiveTable).objects;return objects?{...table,objects:objects.filter(object=>!triggers.includes(object.name))}:table;});}
const typedTriggers=['contacts','companies','deals'].flatMap(table=>['insert','update','delete'].map(operation=>`custom_field_${table}_${operation}`));
const privacyTriggers=['entry_privacy_timeline_delete','entry_privacy_task_delete','entry_privacy_handoff_delete'];
/** Complete native source generations in migration order; never arbitrary missing tables. */
export function nativeCatalogGenerations(catalog:ArchiveTable[]){const companyRuleReviews=preCompanyOwnerReviewCatalog(catalog),companyRules=preCompanyContactOwnerCatalog(catalog),recipients=preDraftRecipientsCatalog(companyRules),beforeQuotes=preQuoteCatalog(catalog),beforeSequences=beforeSlice(beforeQuotes,sequenceArchiveTables),beforeLeads=beforeSlice(beforeSequences,leadArchiveTables),formNotifications=preFormSubmissionNotificationCatalog(catalog),zoom=beforeSlice(formNotifications,zoomArchiveTables),mailbox=preMailboxCatalog(zoom),saved=beforeSlice(zoom,savedViewArchiveTables),beforeBoth=preMailboxCatalog(saved),obligations=preObligationCatalog(saved),merged=preMailboxCatalog(obligations),candidateCurrent=preMailboxCatalog(formNotifications),candidateZoom=beforeSlice(candidateCurrent,savedViewArchiveTables),candidate=preObligationCatalog(candidateZoom),graph=preGraphProposalCatalog(candidate),prior=preGraphProposalCatalog(merged),notifications=preDirectNotificationCatalog(prior),personal=beforeSlice(notifications,personalSlackArchiveTables,['slack_personal_enqueue','slack_personal_entry_delete','slack_personal_task_delete','slack_personal_handoff_delete']),door=beforeSlice(notifications,[],['orbit_agent_timeline','orbit_agent_native_audit','orbit_native_record_event']),common=beforeSlice(door,personalSlackArchiveTables,['slack_personal_enqueue','slack_personal_entry_delete','slack_personal_task_delete','slack_personal_handoff_delete']),values=preTypedWorkflowCatalog(common),workflows=beforeSlice(values,workflowArchiveTables,['workflow_activity','workflow_form','workflow_snapshot_event','workflow_snapshot_association',...['contacts','companies','opportunities'].flatMap(t=>['insert','update','erasure'].map(o=>`workflow_${t}_${o}`))]),failures=preCallFailureCatalog(workflows),sources=preSourceRemovalCatalog(failures),typed=beforeSlice(sources,typedFieldArchiveTables,typedTriggers),privacy=beforeSlice(typed,['entry_privacy'],privacyTriggers),calendar=beforeSlice(privacy,calendarWritebackArchiveTables),erasure=beforeSlice(calendar,['call_erased_numbers']),calls=beforeSlice(erasure,callingArchiveTables),mailRule=preCaptureMailRuleCatalog(calls),recordMail=preRecordMailCatalog(mailRule),formAssignment=preFormAssignmentCatalog(recordMail),ownership=preOwnershipCatalog(formAssignment),dashboards=preDashboardCatalog(ownership),shares=preReportShareCatalog(dashboards),slack=preSlackCatalog(shares),library=preLibraryCatalog(slack),capabilities=preOptOutCapabilityCatalog(library),forecast=preForecastCatalog(capabilities),optOut=preOptOutCatalog(forecast),sending=preSendingCapacityCatalog(optOut),forms=preFormAbuseCatalog(sending),tasks=preRelationshipCatalog(forms),pipelines=preTaskCatalog(tasks);return [catalog,companyRuleReviews,companyRules,recipients,beforeQuotes,beforeSequences,beforeLeads,formNotifications,zoom,candidateCurrent,mailbox,saved,beforeBoth,obligations,merged,candidateZoom,candidate,graph,prior,notifications,personal,door,common,values,workflows,failures,sources,typed,privacy,calendar,erasure,calls,mailRule,recordMail,formAssignment,ownership,dashboards,shares,slack,library,capabilities,forecast,optOut,sending,forms,tasks,pipelines,prePipelineCatalog(pipelines)];}
export const preCallingCatalog=(catalog:ArchiveTable[])=>nativeCatalogGenerations(catalog).find(generation=>!generation.some(table=>table.name==='call_events'))!;
export const legacyNativeCatalog=(catalog:ArchiveTable[])=>nativeCatalogGenerations(catalog).at(-1)!;
