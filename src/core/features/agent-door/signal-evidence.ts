import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {payloadHash} from '../../platform/source-security';
import {domainEventStatements} from '../effects/event-statements';
import {GraphRecords} from '../graph/repository';
import {customerSignalSql} from '../signals/test-events';
import {refused} from './answers';
import {observation,utc,visibleRecords} from './evidence-cutoff';
import {parentEvidence,parentSql,referenceIds,type ParentRow} from './reply-parent';
import {AgentAccess} from './native-access';

// A newly restricted link hides the whole signal. A newly added visible
// link cannot supply (or disambiguate) the historical person/deal pair.
const reviewedSignal = `WITH ${visibleRecords('?1','?2')},
  current_links AS (
    SELECT l.record_type,l.record_id,${utc('l.linked_at')} AS linked_at,c.contactability
    FROM signal_links l LEFT JOIN contacts c ON l.record_type='contact' AND c.id=l.record_id
    WHERE l.signal_id=?3
  ), observed AS (
    SELECT * FROM current_links WHERE linked_at<=?4
  ), reviewed AS (
  SELECT s.id,s.source_id,s.source_event_id,s.type,s.subject,${utc('s.occurred_at')} AS occurred_at,
    s.received_at,s.created_at,
    (SELECT json_group_array(json_object('record_type',record_type,'record_id',record_id,
      'linked_at',linked_at,'contactabilityNow',contactability) ORDER BY record_type,record_id) FROM observed) AS links,
    e.created_at AS provider_recorded_at,c.captured_at,
    CASE WHEN ?5 IS NOT NULL AND (e.id IS NOT NULL OR c.id IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM current_links WHERE linked_at IS NULL AND record_type IN ('contact','opportunity'))
      AND (SELECT count(*) FROM observed WHERE record_type IN ('contact','opportunity'))=2
      AND EXISTS (SELECT 1 FROM observed person JOIN observed deal
        JOIN opportunity_contacts oc ON oc.opportunity_id=deal.record_id AND oc.contact_id=person.record_id
        WHERE person.record_type='contact' AND person.contactability='contactable'
          AND deal.record_type='opportunity' AND deal.record_id=?5 AND ${utc('oc.created_at')}<=?4)
      THEN CASE WHEN e.id IS NOT NULL THEN json_extract(s.payload_json,'$.data.body') ELSE c.body END
    END AS body
  FROM signals s
  LEFT JOIN mail_provider_events e ON s.type='email.replied' AND s.source_id='sendgrid-replies'
    AND e.id=?6 AND s.source_event_id=?7 AND e.payload_hash=s.payload_hash AND ${utc('e.created_at')}<=?4
    AND NOT EXISTS (SELECT 1 FROM mail_provider_conflicts f WHERE f.event_id=e.id
      AND coalesce(${utc('f.created_at')},'')<=?4)
    AND s.confidence='observed' AND CASE WHEN json_valid(s.payload_json) THEN
      ${customerSignalSql()} AND json_extract(s.payload_json,'$.data.replyClassification')='human'
      AND json_extract(s.payload_json,'$.data.messageId')=s.source_event_id END
  LEFT JOIN capture_items c ON s.type='email.replied' AND s.source_id<>'sendgrid-replies'
    AND c.signal_id=s.id AND c.source_id=s.source_id AND c.kind='message'
    AND CASE WHEN json_valid(s.payload_json) THEN ${customerSignalSql()} END
    AND ${utc('c.captured_at')}<=?4
  WHERE s.id=?3 AND ${utc('s.received_at')}<=?4 AND ${utc('s.created_at')}<=?4
    AND NOT EXISTS (SELECT 1 FROM current_links l WHERE NOT EXISTS (
      SELECT 1 FROM visible v WHERE v.kind=l.record_type AND v.id=l.record_id))
  )`;

interface SignalRow {
  type:string; links:string; body:string|null; provider_recorded_at:string|null; captured_at:string|null;
}

export async function signalEvidence(bindings:PlatformBindings,ctx:ToolContext,id:string,asOf:string,deal:unknown,contact?:unknown) {
  const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
  const graph = new GraphRecords(bindings.DB,access,domainEventStatements);
  // Derive the indexed receipt key privately. Recheck event identity, hash,
  // both clocks, all links and authority together before returning anything.
  const identity = await bindings.DB.prepare(`SELECT source_event_id,
      CASE WHEN ? IS NOT NULL AND json_valid(payload_json) THEN json_extract(payload_json,'$.data.references') END AS refs
    FROM signals
    WHERE id=? AND source_id='sendgrid-replies' AND type='email.replied' AND length(source_event_id)<=998`)
    .bind(contact??null,id).first<{source_event_id:string;refs:unknown}>();
  const event = identity?.source_event_id??null;
  const receipt = event ? 'reply:'+await payloadHash(event) : null;
  const params = [actor.tenantId,actor.workspaceId,id,asOf,deal??null,receipt,event];
  if (contact!==undefined) {
    const refs = identity?.refs, ids = referenceIds(event,refs);
    const {results:[row]} = await graph.read<ParentRow>(actor,reviewedSignal+parentSql,
      [...params,contact,JSON.stringify(ids),ids.length ? refs : null]);
    if (!row) throw refused('resource_unavailable');
    return {...observation(asOf),signal_id:id,parent:parentEvidence(row)};
  }
  const {results:[row]} = await graph.read<SignalRow>(actor,reviewedSignal+' SELECT * FROM reviewed',params);
  if (!row) throw refused('resource_unavailable');
  const {links,body,provider_recorded_at,captured_at,...signal} = row;
  const replyReceipt = provider_recorded_at ? {source:'sendgrid-replies',recorded_at:provider_recorded_at}
    : captured_at ? {source:'capture',recorded_at:captured_at} : null;
  return {...observation(asOf),signal,links:JSON.parse(links),
    ...(signal.type==='email.replied' ? {replyReceipt} : {}),
    ...(deal ? {reply:typeof body==='string' ? {body} : null} : {})};
}
