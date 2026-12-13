import { createId } from '../../shared/ids';
import { normalizedPhone } from '../calls/provider';
import { currentGrant, guard as delegationGuard } from '../delegation/authority';
import { installation, snapshot } from '../delegation/evidence';
import { nativeAuthority } from '../delegation/native-authority';
import { deny, random, revision, scoped, type Grant } from '../delegation/protocol';
import type { AuthenticatedOperator } from '../identity';
import { actorFence, clearGuards, guard, version, type Fence } from '../identity/store';
import { audit } from '../records/shared';
import { suppressionContextFence, suppressionHashes, suppressionPredicate } from '../records/suppression';
import { relatedProviderOutcome, reservedStopStatements } from './reserved-outcomes';
import {
  currentNativeTarget, currentReservedSource, nativeTarget, requireReservedAvailable, reservedAvailable,
  reservedReport, reservedSelection, reservedTarget, routeDecision,
  type ReservedReport, type ReservedRouteAuthority, type ReservedRouteTarget, type ReservedSelection, type ReservedTarget,
} from './reserved-authority';

interface SavedAct {
  handoff_id: string;
  opportunity_id: string;
  contact_id: string;
  source_signal_id: string | null;
  source_revision: string;
  installation_id: string;
  owner_id: string;
  assignee_id: string;
  assigned_to: string | null;
  status: 'open' | 'completed' | 'cancelled';
  handoff_revision: string;
  handoff_created_at: string;
  channel: 'email' | 'phone';
  destination: string;
  subject: string | null;
  body: string;
  limitation: string;
  revision: string;
  authority_revision: string;
  expires_at: string;
  report_entry_id: string | null;
  report_revision: string | null;
}

async function savedAct(db: D1Database, target: ReservedTarget) {
  return db.prepare(`SELECT a.*,h.opportunity_id,h.assignee_id AS assigned_to,h.status,h.created_at AS handoff_created_at,h.revision AS handoff_revision
    FROM prospect_reserved_acts a JOIN handoff_tasks h ON h.id=a.handoff_id
    WHERE h.id=? AND h.opportunity_id=?`).bind(target.handoffId,target.opportunityId).first<SavedAct>();
}

type RouteSelection = Omit<ReservedRouteTarget,'sourceRevision'|'preparedRevision'>;

async function nativeFacts(db: D1Database, target: RouteSelection) {
  const {epoch} = await installation(db);
  const args = [target.opportunityId,target.contactId,target.assigneeId];
  const person = await db.prepare(currentNativeTarget).bind(...args).first<{owner_id:string;email:string|null;phone:string|null}>();
  const address = target.channel === 'email' ? person?.email?.trim().toLowerCase() : person?.phone && normalizedPhone(person.phone);
  if (!person || !address || address !== target.destination) return deny(409,'RESERVED_TARGET_CHANGED');
  const { owner_id, email, phone } = person;
  const noOperatorEmail = "NOT EXISTS(SELECT 1 FROM operators WHERE lower(trim(email))=lower(?))";
  const emailRoute = target.channel === 'email';
  if (emailRoute && !await db.prepare(`SELECT 1 WHERE ${noOperatorEmail}`).bind(target.destination).first()) {
    deny(409,'RESERVED_TARGET_CHANGED');
  }
  if (!emailRoute) {
    // The digit ordered glob only bounds the candidates. Orbit's phone normalization decides identity.
    const candidates = await db.prepare('SELECT id,phone FROM contacts WHERE id<>? AND phone GLOB ?')
      .bind(target.contactId,'*'+target.destination.slice(1).split('').join('*')+'*').all<{id:string;phone:string}>();
    if (candidates.results.some(candidate => normalizedPhone(candidate.phone) === target.destination)) deny(409,'RESERVED_TARGET_CHANGED');
  }
  const sourceArgs = [target.contactId,target.sourceSignalId,target.opportunityId];
  const source = await db.prepare(currentReservedSource).bind(...sourceArgs).first<{source_revision:string}>();
  if (!source) return deny(409,'RESERVED_SOURCE_CHANGED');
  const sourceRevision = source.source_revision;
  // A pre-existing anonymous stop wins even when the record's contactability appears eligible.
  const hasContexts = await db.prepare('SELECT 1 FROM privacy_matching_contexts LIMIT 1').first();
  const tokens = hasContexts ? await suppressionHashes(db,email) : [];
  const matchesSuppression = suppressionPredicate(tokens);
  if (await db.prepare(`SELECT 1 WHERE ${matchesSuppression}`).first()) deny(409,'RESERVED_TARGET_CHANGED');
  const contextFences = hasContexts || !email ? suppressionContextFence(db,tokens) : [
    db.prepare("INSERT INTO runtime_controls(name,value) SELECT 'prospect_reserved_context',NULL WHERE EXISTS(SELECT 1 FROM privacy_matching_contexts)")
  ];
  const fence: Fence = {
    sql: `(SELECT epoch FROM delegation_installation)=?
      AND EXISTS(SELECT 1 FROM (${currentNativeTarget}) WHERE owner_id=? AND email IS ? AND phone IS ?)
      AND EXISTS(SELECT 1 FROM (${currentReservedSource}) WHERE source_revision=?)
      AND NOT (${matchesSuppression}) ${emailRoute ? 'AND '+noOperatorEmail : ''}`,
    args: [epoch,...args,owner_id,email,phone,...sourceArgs,sourceRevision,...(emailRoute?[target.destination]:[])],
  };
  return {ownerId:owner_id,sourceRevision,fence,contextFences};
}

type ReservedDecision = Extract<Awaited<ReturnType<typeof routeDecision>>,{state:'reserved'}>;
function commitFence(db:D1Database, facts:Awaited<ReturnType<typeof nativeFacts>>, authority:ReservedDecision, exact:Fence) {
  return [...facts.contextFences,guard(db,{
    sql:`${reservedAvailable} AND (${facts.fence.sql}) AND (${authority.fence.sql}) AND (${exact.sql})
      AND ?>strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    args:[...facts.fence.args,...authority.fence.args,...exact.args,authority.expiresAt],
  })];
}

async function commit(db: D1Database, statements: D1PreparedStatement[]) {
  try {
    await db.batch(statements);
  } catch (error) {
    if (/identity_guards|CHECK constraint failed: value = 1|delegation_guards|runtime_controls\.value|prospect_reserved_acts\.handoff_id|handoff_tasks\.id/.test(String(error))) {
      deny(409,'RESERVED_ACT_CHANGED');
    }
    throw error;
  }
}

function handoffEvent(db:D1Database, opportunityId:string, actor:string, at:string, payload:unknown) {
  const id = createId();
  return [
    db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
      VALUES(?,'handoff.updated',?,?,'operator',?,'orbit-handoff',?)`).bind(id,at,at,actor,JSON.stringify(payload)),
    db.prepare("INSERT INTO timeline_entry_records VALUES(?,'opportunity',?)").bind(id,opportunityId),
  ];
}

async function authorityTarget(target:RouteSelection, handoffId:string, sourceRevision:string, subject:string|null, body:string) {
  const preparedRevision = await revision({target,handoffId,sourceRevision,subject,body});
  return {...target,sourceRevision,preparedRevision};
}

function actRevision(act:ReservedRouteTarget, permission:ReservedDecision, installationId:string, ownerId:string) {
  return revision({act,installationId,ownerId,authorityRevision:permission.revision,limitation:permission.limitation});
}

function savedReference(target: ReservedTarget, revision: string) {
  return {state:'reserved' as const,target:nativeTarget(target),revision,
    url:`/delegation/handoffs/${target.opportunityId}/reserved/${target.handoffId}`};
}

export interface ReservedAgent {
  actor: string;
  client: string;
  grant?: Grant;
}

async function requireAgent(db: D1Database, agent: ReservedAgent, target: ReservedTarget, scope: string) {
  await nativeAuthority(db, agent.actor);
  if (agent.grant) {
    if (agent.grant.principal_id !== agent.actor) deny(403,'SCOPE_DENIED');
    scoped(await currentGrant(db,agent.grant.id,agent.grant),nativeTarget(target),scope);
  }
}

/** The calling agent door admits this write under company policy. The
 * reservation independently covers the named person's exact customer act. */
export async function proposeReservedAct(db:D1Database, agent:ReservedAgent, authority:ReservedRouteAuthority, input:ReservedSelection) {
  input = reservedSelection.parse(input);
  await requireAgent(db,agent,input,'crm.handoff.write');
  await requireReservedAvailable(db);
  const before = await snapshot(db,`opportunities/${input.opportunityId}`);
  if (before.revision !== input.opportunityRevision) deny(409,'RESERVED_TARGET_CHANGED');
  const {prepared,opportunityId,contactId,assigneeId,sourceSignalId,handoffId} = input;
  const target = {opportunityId,contactId,assigneeId,sourceSignalId,channel:prepared.channel,destination:prepared.destination};
  const facts = await nativeFacts(db,target);
  const act = await authorityTarget(target,handoffId,facts.sourceRevision,prepared.subject,prepared.body);
  const permission = await routeDecision(authority,act);
  if (permission.state === 'skipped') return permission;
  const savedRevision = await actRevision(act,permission,before.installationId,facts.ownerId);
  const previous = await savedAct(db,input);
  if (previous && (previous.revision !== savedRevision || previous.status !== 'open' || previous.assigned_to !== assigneeId)) {
    deny(409,'RESERVED_ACT_CHANGED');
  }

  const at = new Date().toISOString();
  const title = 'Reserved prospecting act';
  const description = 'Open the reserved act to review its current authority and exact prepared material.';
  const payload = {handoffId,title,status:'open',assigneeId,sourceClientId:agent.client,evidence:[sourceSignalId]};
  const fenceId = random();
  const exact = previous ? {
    sql:`EXISTS(SELECT 1 FROM prospect_reserved_acts a JOIN handoff_tasks h ON h.id=a.handoff_id
      WHERE h.id=? AND h.opportunity_id=? AND h.assignee_id=? AND h.status='open' AND h.revision=?
      AND a.revision=? AND a.installation_id=? AND a.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
    args:[handoffId,opportunityId,assigneeId,previous.handoff_revision,savedRevision,before.installationId],
  } : {sql:'NOT EXISTS(SELECT 1 FROM handoff_tasks WHERE id=?)',args:[handoffId]};
  await commit(db,[
    ...(agent.grant ? [delegationGuard(db,fenceId,before.epoch,agent.grant)] : []),
    ...commitFence(db,facts,permission,exact),
    ...(previous ? [] : [
      db.prepare(`INSERT INTO handoff_tasks(id,opportunity_id,title,description,assignee_id,due_at,status,
        source_client_id,actor_id,revision,created_at,updated_at) VALUES(?,?,?,?,?,NULL,'open',?,?,?,?,?)`)
        .bind(handoffId,opportunityId,title,description,assigneeId,agent.client,agent.actor,savedRevision,at,at),
      db.prepare('INSERT INTO handoff_contacts(handoff_id,contact_id) VALUES(?,?)').bind(handoffId,contactId),
      db.prepare(`INSERT INTO prospect_reserved_acts(handoff_id,contact_id,source_signal_id,source_revision,
        installation_id,owner_id,assignee_id,channel,destination,subject,body,limitation,revision,authority_revision,expires_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(handoffId,contactId,sourceSignalId,facts.sourceRevision,before.installationId,
        facts.ownerId,assigneeId,prepared.channel,prepared.destination,prepared.subject,prepared.body,permission.limitation,
        savedRevision,permission.revision,permission.expiresAt),
      ...handoffEvent(db,opportunityId,agent.actor,at,payload),
      audit(db,agent.actor,'prospect.reserved','opportunity',opportunityId,{handoffId,contactId,sourceSignalId,sourceClientId:agent.client}),
    ]),
    clearGuards(db),
    db.prepare('DELETE FROM delegation_guards WHERE id=?').bind(fenceId),
  ]);
  await requireAgent(db,agent,input,'crm.handoff.write');
  return savedReference(input,savedRevision);
}

/** The browser integration admits the actual request with Orbit's native identity. */
type NativeAuthentication = (request:Request) => Promise<AuthenticatedOperator | undefined>;

async function personContext(db:D1Database, request:Request, authenticate:NativeAuthentication, target:ReservedTarget) {
  if (request.headers.has('Authorization')) deny(403,'NATIVE_SESSION_REQUIRED');
  const operator = await authenticate(request);
  if (!operator) return deny(401,'NATIVE_SESSION_REQUIRED');
  const actor = operator.operatorId;
  await nativeAuthority(db,actor);
  const saved = await savedAct(db,reservedTarget.parse(target));
  if (!saved || saved.assignee_id !== actor || saved.assigned_to !== actor) return deny(404,'NOT_FOUND');
  const row = await db.prepare(`SELECT ${version('o')} AS authority_version FROM operators o WHERE o.id=?`)
    .bind(actor).first<{authority_version:number}>();
  if (!row) return deny(403,'NATIVE_SESSION_REQUIRED');
  return {saved,actor,session:actorFence({id:operator.sessionId,operator:{id:actor,version:row.authority_version}},Date.now())};
}

async function currentAct(
  db:D1Database, authority:ReservedRouteAuthority, context:Awaited<ReturnType<typeof personContext>>,
) {
  await requireReservedAvailable(db);
  const {saved,session,actor} = context;
  if (saved.status !== 'open' || !saved.source_signal_id || saved.report_entry_id) {
    return deny(409,'RESERVED_ACT_CHANGED');
  }
  const target = {opportunityId:saved.opportunity_id,contactId:saved.contact_id,assigneeId:actor,channel:saved.channel,
    destination:saved.destination,sourceSignalId:saved.source_signal_id};
  const facts = await nativeFacts(db,target);
  if (facts.ownerId !== saved.owner_id || facts.sourceRevision !== saved.source_revision) deny(409,'RESERVED_ACT_CHANGED');
  const act = await authorityTarget(target,saved.handoff_id,facts.sourceRevision,saved.subject,saved.body);
  const permission = await routeDecision(authority,act);
  if (permission.state === 'skipped') return permission;
  if (permission.revision !== saved.authority_revision || permission.limitation !== saved.limitation ||
    saved.revision !== await actRevision(act,permission,saved.installation_id,saved.owner_id)) deny(409,'RESERVED_AUTHORITY_CHANGED');
  const exact:Fence = {
    sql:`(${session.sql}) AND EXISTS(
      SELECT 1 FROM prospect_reserved_acts a JOIN handoff_tasks h ON h.id=a.handoff_id
      WHERE a.handoff_id=? AND h.opportunity_id=? AND h.assignee_id=? AND h.status='open' AND h.revision=?
      AND a.revision=? AND a.report_entry_id IS NULL AND a.installation_id=(SELECT id FROM delegation_installation)
      AND a.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
    args:[...session.args,saved.handoff_id,saved.opportunity_id,actor,saved.handoff_revision,saved.revision],
  };
  return {state:'current' as const,fences:commitFence(db,facts,permission,exact)};
}

/** Opening or copying this material has no dispatch or completion effect. */
export async function openReservedAct(
  db:D1Database, request:Request, authenticate:NativeAuthentication, authority:ReservedRouteAuthority, target:ReservedTarget,
) {
  const context = await personContext(db,request,authenticate,target);
  const live = await currentAct(db,authority,context);
  if (live.state === 'skipped') return {state:'skipped' as const};
  await commit(db,[...live.fences,clearGuards(db)]);
  const {saved} = context;
  return {...savedReference(target,saved.revision),contactId:saved.contact_id,limitation:saved.limitation,assigneeId:saved.assignee_id,
    source:{signalId:saved.source_signal_id,revision:saved.source_revision},
    prepared:{channel:saved.channel,destination:saved.destination,subject:saved.subject,body:saved.body}};
}

export async function completeReservedAct(
  db:D1Database, request:Request, authenticate:NativeAuthentication, authority:ReservedRouteAuthority, target:ReservedTarget, report:ReservedReport,
) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) deny(403,'SCOPE_DENIED');
  report = reservedReport.parse(report);
  const context = await personContext(db,request,authenticate,target);
  const {saved,actor} = context;
  if (saved.revision !== report.revision) deny(409,'RESERVED_ACT_CHANGED');
  const live = await currentAct(db,authority,context);
  if (live.state === 'skipped') return {state:'skipped' as const};
  const at = new Date().toISOString(), completionRevision = random();
  const evidence = {kind:'operator_report' as const,outcome:report.outcome,reportedBy:actor,reportedAt:at,revision:saved.revision};
  const entry = createId();
  // The handoff's native evidence list includes the attributed outcome and the source.
  const handoffEvidence = {handoffId:saved.handoff_id,title:'Reserved prospecting act',status:'completed',
    assigneeId:actor,evidence:[saved.source_signal_id,entry]};
  const stop = report.outcome === 'stop' || report.outcome === 'reply'
    ? await reservedStopStatements(db,saved,report.outcome,actor,at) : [];
  await commit(db,[
    ...live.fences,
    db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
      VALUES(?,'prospect.reserved.reported',?,?,'operator',?,'prospect-reserved',?)`)
      .bind(entry,at,at,actor,JSON.stringify({...evidence,handoffId:saved.handoff_id})),
    db.prepare("INSERT INTO timeline_entry_records VALUES(?,'opportunity',?),(?,'contact',?)").bind(entry,saved.opportunity_id,entry,saved.contact_id),
    db.prepare('UPDATE prospect_reserved_acts SET report_entry_id=?,report_revision=? WHERE handoff_id=?')
      .bind(entry,completionRevision,saved.handoff_id),
    db.prepare("UPDATE handoff_tasks SET status='completed',revision=?,updated_at=? WHERE id=?")
      .bind(completionRevision,at,saved.handoff_id),
    ...handoffEvent(db,saved.opportunity_id,actor,at,handoffEvidence),
    audit(db,actor,'prospect.reserved.reported','opportunity',saved.opportunity_id,{handoffId:saved.handoff_id,contactId:saved.contact_id,outcome:report.outcome,entry}),
    ...stop,
    clearGuards(db),
  ]);
  return {state:'reported' as const,entryId:entry,report:evidence};
}

export async function verifyReservedAct(db:D1Database, agent:ReservedAgent, target:ReservedTarget, providerSignalId?: string) {
  target = reservedTarget.parse(target);
  await requireAgent(db,agent,target,'crm.evidence.read');
  await requireReservedAvailable(db);
  const current = await installation(db);
  const saved = await savedAct(db,target);
  if (!saved || saved.installation_id !== current.id) return deny(404,'NOT_FOUND');
  const report = saved.report_entry_id && saved.status==='completed' && saved.handoff_revision===saved.report_revision
    ? await db.prepare(`SELECT id AS entryId,actor_id AS reportedBy,occurred_at AS reportedAt,
      json_extract(payload_json,'$.outcome') AS outcome FROM timeline_entries
      WHERE id=? AND source='prospect-reserved' AND kind='prospect.reserved.reported' AND actor_type='operator'
      AND actor_id=? AND json_extract(payload_json,'$.handoffId')=? AND json_extract(payload_json,'$.revision')=?
      AND EXISTS(SELECT 1 FROM timeline_entry_records WHERE timeline_entry_id=timeline_entries.id AND record_type='opportunity' AND record_id=?)
      AND EXISTS(SELECT 1 FROM timeline_entry_records WHERE timeline_entry_id=timeline_entries.id AND record_type='contact' AND record_id=?)`)
      .bind(saved.report_entry_id,saved.assignee_id,saved.handoff_id,saved.revision,saved.opportunity_id,saved.contact_id)
      .first<{entryId:string;reportedBy:string;reportedAt:string;outcome:ReservedReport['outcome']}>()
    : null;
  const providerEvidence = await relatedProviderOutcome(db,saved,providerSignalId);
  const fenceId = random();
  await commit(db,[
    ...(agent.grant ? [delegationGuard(db,fenceId,current.epoch,agent.grant)] : []),
    guard(db,{sql:reservedAvailable,args:[]}),
    clearGuards(db),
    db.prepare('DELETE FROM delegation_guards WHERE id=?').bind(fenceId),
  ]);
  return {target:nativeTarget(target),state:saved.status,revision:saved.revision,
    report:report ? {kind:'operator_report' as const,...report} : null,providerEvidence};
}
