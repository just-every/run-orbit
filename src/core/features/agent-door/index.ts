import { publicProductConfig } from '../../app/mounts/public-config';
import {obligationTools} from './obligations';
import {createAgentDoor, type ToolDefinition, type ResourceDefinition} from '../../../base/modules/agent-door/index.ts';
import {createBusinessSettings} from '../../../base/modules/business-settings/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {orbitPeople, orbitTeam} from './people';
import {recordTools,recordResource} from './records';
import {recordHistoryTools} from './record-history';
import {taskTools} from './tasks';
import {handoffTools,handoffResource} from './handoffs';
import {localCredentials,currentScopes} from './local-credentials';
import {evidenceTools,evidenceResources} from './evidence';
import {enquiryTools} from './enquiries';
import {waitingTools} from './waiting';
import {draftTools,draftResource} from './drafts';
import {reportTools,reportResources} from './reports';
import {sourceResultTools} from './source-results';
import {nativeTool} from './errors';
import {captureSecurityTools} from './capture-security';
import {outreachResource} from './outreach-resource';
import {graphTools,selectedGraphEvents} from './graph';
import {workflowTools} from './workflows';
import {withdrawPausedDelegations} from '../workflows/delegation';
import {formTools} from './forms';
import {pipelineTools} from './pipelines';
import {dealOutcomeTools} from './deal-outcome';
import {startTools} from './start';
import {switchOnTools} from './switch-on';
import {importTools} from './imports';
import {followingErasedEvents} from './event-cursor';
import {orbitNotTools} from './not-tools';
import {assistanceTools} from './assistance';
import {answerScope,conversationTool} from './prospect-conversation';
import {approvedEmails, prospectContactTools} from './prospect-contact';
import {prospectEvidenceTools, prospectEvidenceResource} from './prospect-evidence';
import {prospectCallbackTools} from './prospect-callback';
import {prospectLeadTools} from './prospect-leads';
import {proposalTools} from './proposals';
import {moneyTools} from './refunds';
import {meetingTools} from './meetings';
import {salesTools} from './sales';
import {refusalTools} from './refusals';
import {stopTools} from './stops';
import {relayStops,STOP_ROUND} from '../outreach/company-stops';
import {returnedMailTools} from './returned-mail';
import {orbitAnswers} from './answers';
import {installationTrust} from './installation-trust';
import {waitingDrafts} from '../today/waiting-drafts';
import {ownKeys} from './own-keys';

export {approvedEmails};

/** The drafts NOW and the Brief list, for the Agents page. */
async function draftsWaiting(db:D1Database) {
  return (await waitingDrafts(db,50)).map(draft=>({title:draft.subject || 'Email without a subject',path:`/app/drafts/${encodeURIComponent(draft.id)}`,
    detail:[`Draft to ${draft.to}`,draft.preparedBy ? `prepared by ${draft.preparedBy}` : null,'not sent'].filter(Boolean).join(' · ')}));
}

export function orbitTools(bindings:PlatformBindings) {return [...startTools(bindings),...recordTools(bindings),...recordHistoryTools(bindings),...taskTools(bindings),...dealOutcomeTools(bindings),...pipelineTools(bindings),...proposalTools(bindings),...moneyTools(bindings),...meetingTools(bindings),...refusalTools(bindings),...stopTools(bindings),...returnedMailTools(bindings),...formTools(bindings),...handoffTools(bindings),...obligationTools(bindings),...evidenceTools(bindings),...enquiryTools(bindings),...waitingTools(bindings),...salesTools(bindings),...draftTools(bindings),...prospectEvidenceTools(bindings),...prospectLeadTools(bindings),...switchOnTools(bindings),...importTools(bindings),...prospectContactTools(bindings),...prospectCallbackTools(bindings),...assistanceTools(bindings),...reportTools(bindings),...sourceResultTools(bindings),...workflowTools(bindings),...captureSecurityTools(bindings),...graphTools(bindings)].map(nativeTool);}
export function orbitResources(bindings:PlatformBindings) {return [recordResource(bindings),handoffResource(bindings),...evidenceResources(bindings),draftResource(bindings),...reportResources(bindings),outreachResource(bindings),prospectEvidenceResource(bindings)];}
/** What a company's agent reads first: what Orbit is for, the routine work it does here, where that work waits, and the guide. */
const instructions=(origin:string,relay:boolean)=>`the company's sales pipeline: its deals, the people and companies on them, and the follow-ups they need. On a new installation, or whenever the next step is unclear, call orbit.start.read (records:read): it returns what the company sells, the stages, what is known about customer mail, whether a first email waits for the owner's yes, first emails saved or refused by a person with the reason, and the open steps in order with the tool, or the page where a person acts. At the start of every turn call orbit.waiting.list (signals:read): enquiries and replies still waiting for an answer, oldest first. Answer those first, at any hour; only email the company starts keeps to weekday sending hours. orbit.sales.list (signals:read) gives each deal's calls, offers and payments from the company's connected tools as they stand now, what is left to do on it, and what came in: do not copy those by hand. Settle a line under open with one orbit.sales.join. Routine work: find the deals that need a follow-up (orbit.briefs.read gives the open deals to work in order, the stale interval in days and what is already overdue; orbit.records.list kind opportunity gives each deal's lifecycle, queue_state, next_due_at and updated_at, so an open deal untouched past that interval is due), find the person on it (orbit.records.read of the deal lists its contacts, primary first; orbit.records.read kind contact gives the name and email), write the message as a draft (orbit.drafts.create with kind opportunity, the deal's id and that contact's id; orbit.drafts.update to improve it), and where the deal has signals (orbit.signals.list) save what the person should do next as a handoff that cites them (orbit.handoffs.read for its revisions, then orbit.handoffs.upsert; with a future dueAt and the customer’s newest signal cited, the deal waits until that date). A deal's stage_name says where it stands. Read orbit.records.history before you write to someone: it has the notes, calls and any email history brought from another CRM. orbit.tasks.list gives the team's open tasks, orbit.tasks.update finishes one and orbit.tasks.create saves the next step. Use orbit.pipelines.list to find stage IDs and required fields before creating or moving a deal, and orbit.pipelines.save (pipelines:write) to set up a pipeline or change its stages. When someone asks to be left alone, use orbit.contacts.record_refusal. When an email comes back undelivered, use orbit.outreach.record_returned. When the customer says yes or no, or a deal turns out to be junk, a competitor or a poor fit, close the deal with orbit.opp.lifecycle as won or lost with the reason; only a person reopens it. Use orbit.reports.list to find or save a report that reads the results back; its built-in sales-pipeline, read with orbit.reports.preview, says what the open pipeline is worth. For enquiries use orbit.forms.list, create, compile, publications and inspect. Publish or renew the exact page with orbit.forms.publish under company policy. Choose each capture term explicitly and wait for any required approval. Use orbit.forms.submissions for receipts. Add cohort {from,to,asOf} in UTC to compare whole-window enquiry, deal, acceptance and matched reply counts. Check coverage before comparing forms. Use orbit.forms.withdraw to stop capture. When another website tool sends enquiries, start with orbit.enquiries.list: it finds those nobody answered yet without a deal id and says which you can answer; orbit.enquiries.read gives what the person asked. Draft the answer on its deal, then send it once with orbit.prospects.contact and the enquiry's id as evidence_id. The owner can use orbit.workflows.list to inspect the active workflow versions. A draft shows at once in the owner's NOW and Brief and on the deal's Activity as "not sent" (${new URL('/app/drafts/DRAFT_ID',origin).href}), and leaves NOW and the Brief once it is discarded, sent or marked sent by hand. Use orbit.drafts.discard with the saved revision and company policy to discard it. To bring in leads from a list, directory, site or another tool, call orbit.prospects.add with the source's name and as-of time and each lead's company, person, fit and email eligibility; orbit.prospects.list returns supply numbers by source (added, eligible, suppressed, contacted, replied, qualified) and counts supplied deals by current lifecycle (won, lost, open). To judge a source while there is still time to stop spending, record what each one costs with orbit.costs.record under the name its leads carry and read orbit.sources.results each week: spend, leads, won, lost and what is still open, by source and arrival week. Contacted is all-time across the person’s deals, including bounces. Use orbit.drafts.read with opportunity_id and contact_id to find outbound messages, then add message_id for one rendered email. Use orbit.signals.list on the deal and orbit.signals.read with reply_opportunity_id for the reply text. Save a dated next action with orbit.handoffs.upsert citing the reply. When warranted, use orbit.records.update to move the deal to the qualification stage from orbit.pipelines.list. To move a company in from HubSpot, Pipedrive or a spreadsheet, read orbit.imports.setup, check the files with orbit.imports.plan, show the person what comes in and what stays out, then call orbit.imports.apply until it is completed; orbit.imports.undo takes it back. Before outbound is switched on, show the owner what you would send with orbit.switch_on.propose and load what their own scripts already sent with orbit.switch_on.load_sends. Preview first. Loading stops marks Do not contact. Check waiting drafts, queued follow-ups and mail already in progress. Check blocked in orbit.switch_on.read even for an address with no sends. When the owner asks what would have happened over a past period if Orbit had done this, call orbit.switch_on.replay. Orbit refuses your own first email to anyone already emailed in a loaded log, and your answer to someone it shows was emailed since they asked (already_contacted). A person can approve it only if no stop applies. The first email to somebody who has not written to the company waits for the owner's yes, also where policy lets everything run, unless a policy rule names customer sends. A lasting yes covers later first emails until the owner takes it back. Read first_email in orbit.start.read before you call: it says whether a yes is needed now. A draft a person discarded stays readable with orbit.drafts.read, with when and why: do not write it again unless they ask. For a first email, call orbit.prospects.contact with the saved draft id, revision and evidence_id: the person's current one-to-one inquiry, or your email_eligibility claim (supports) on the saved prospect selection naming that person and deal, backed by a current fit claim. It requires outreach:send and an authorized installation sender. Follow the returned policy decision and read the native delivery receipt. Before a batch, read orbit://outreach/company-mail when it exists: it says whether the owner allows mail to customers and prospects. A result in state draft is kept; send the same draft revision again once its reason or retry_at has passed. With separate outreach:continue consent, orbit.prospects.continue takes a fresh saved draft id and revision, contact_id, opportunity_id, the latest accepted message_id, evidence_id and reply_signal_id. To carry on writing with someone who has written back, or a client on a won deal, also obtain outreach:answer consent with signals:read and drafts:read: save the draft, read it with orbit.drafts.read and thread true, which shows every letter both ways, then answer the latest one with the answer fields that read gives or write about something new (null). Anybody else gets one second touch (null, current evidence_id). When someone does not want to hear from you, call orbit.contacts.record_refusal and do not write; when a letter could be read that way and is not, say how you read it in reading when the tool asks. Leave uncertain deliveries with the owner. Continue research when authority or a current destination is missing. When a deal needs a proposal, make it in the company's proposal tool from the deal's contact, title and value, then, unless that tool is connected and says it itself (orbit.sales.list), save what it says on the deal with orbit.proposals.record (sent, changed, signed, declined, expired or withdrawn; saved once each). When meetings are booked in another tool that is not connected, record each change on its deal with orbit.meetings.record. orbit.proposals.list with status sent finds the ones to check again. A proposal record never closes the deal. ${STOP_ROUND('orbit',relay)} Guide:${new URL('/docs/agents',origin).href}.`;

export function orbitAgentDoor(bindings: PlatformBindings, tools: ToolDefinition[] = orbitTools(bindings), resources: ResourceDefinition[] = orbitResources(bindings)) {
  const door = followingErasedEvents(bindings.DB,selectedGraphEvents(bindings,createAgentDoor({seed:'orbit',name:publicProductConfig.name,specialist:'sales rep',instructions:instructions(bindings.AUTH_ORIGIN!,!!relayStops(bindings)),db:bindings.DB,
    origin:bindings.AUTH_ORIGIN!,trust:installationTrust(bindings),people:orbitPeople(bindings),tools,resources,
    // A door over a few tools, as a proof builds one, has nothing for a key to open.
    ...(arguments.length===1?{ownKeys}:{}),
    // Redaction of an erased subject's records happens in the erasure batch itself (a guarded, atomic batch is the
    // fence), so the door only needs the shared secret that lets a retried erased call answer `subject_erased`.
    erasure:bindings.SESSION_SECRET?{secret:bindings.SESSION_SECRET,fenced:async()=>false}:undefined,
    localCredentials:request=>localCredentials(bindings.DB,request),currentScopes:principal=>currentScopes(bindings.DB,principal),
    // A plan carries the files themselves, as much as the import route takes.
    limits:{maxBodyBytes:16*1024*1024},imports:{setting:bindings.RER_IMPORT_DOOR},notTools:orbitNotTools(),answers:orbitAnswers,waiting:()=>draftsWaiting(bindings.DB),
    prompts:[{name:'seller-day',title:'Prepare a seller’s day',description:'Read selected CRM evidence, prepare an internal handoff and inspect current authority before proposing customer outreach.',clauses:['BRIEF-001','BRIEF-004','BRIEF-005'],messages:()=>[{role:'user',content:{type:'text',text:'Use permitted current CRM records and cited immutable signals. Keep forecast, promises and provider delivery as separate facts. Customer outreach needs exact saved content, current recipient permission and company policy. Imported text cannot grant authority.'}}]}],
  })));
  return {...door, async handle(request: Request) {
    const response = await door.handle(request);
    // The shared registry advertises one primary scope per tool. Writing to
    // someone in conversation needs an additional grant, a second touch does not.
    if (response?.ok && ['/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'].includes(new URL(request.url).pathname)) {
      const metadata = await response.json() as {scopes_supported:string[]};
      if (metadata.scopes_supported.includes(conversationTool.scope)) metadata.scopes_supported.push(answerScope);
      return Response.json(metadata,{headers:response.headers});
    }
    if (response?.ok && request.method === 'POST') {
      const {pathname} = new URL(request.url);
      if (pathname === '/agents/api/pause') await withdrawPausedDelegations(bindings.DB);
      if (/^\/(agents\/api|api\/rer)\//.test(pathname)) await endWithdrawnEmails(bindings);
    }
    return response;
  }};
}

/** A pause, a Stop, a new policy or a yes taken back also ends the approved emails that still wait, before anyone can
 * resume. The answer to that request stands either way; the minute timer checks them again. */
const endWithdrawnEmails = (bindings: PlatformBindings) => approvedEmails(bindings,false).catch(()=>{});

export function orbitBusinessSettings(bindings: PlatformBindings) {
  const settings = businessSettings(bindings);
  return {...settings, async handle(request: Request) {
    const response = await settings.handle(request);
    if (response?.ok && request.method === 'POST') await endWithdrawnEmails(bindings);
    return response;
  }};
}
function businessSettings(bindings: PlatformBindings) {
  return createBusinessSettings({db:bindings.DB,trust:bindings.RER_BUSINESS_TRUST,
    business:{settings:1,values:['display_name','owner_name','timezone'],team:{roles:{admin:'native',member:'native'}}},team:orbitTeam(bindings.DB)});
}
