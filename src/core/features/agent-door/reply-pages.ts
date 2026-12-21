import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {domainEventStatements} from '../effects/event-statements';
import {GraphRecords} from '../graph/repository';
import {AgentAccess} from './native-access';
import {asOfInput,observation,utc,visibleRecords} from './evidence-cutoff';
import {objectSchema,string} from './records';

const live = {opportunity_id:string};
const historical = {...live,contact_id:string,asOf:asOfInput,after_signal_id:string,
  limit:{type:'integer',minimum:1,maximum:50}};
export const signalListInput = {
  ...objectSchema(historical,['opportunity_id']),
  oneOf:[objectSchema(live),objectSchema(historical,['opportunity_id','contact_id','asOf'])],
};

// A candidate is not proof of human authorship or message attribution.
// Keep manual and ambiguous replies discoverable. Only the sensitive
// single-record read can establish whether text may be returned.
const replies = `WITH ${visibleRecords('?1','?2')},
  candidates AS MATERIALIZED (
    SELECT s.id,s.type,s.received_at,s.created_at,s.occurred_at,
      ${utc('s.received_at')} AS received,${utc('s.occurred_at')} AS occurred,
      person.linked_at AS contact_linked_at,deal.linked_at AS opportunity_linked_at,
      oc.created_at AS participant_since,c.contactability AS contactabilityNow,
      EXISTS (SELECT 1 FROM signal_links extra WHERE extra.signal_id=s.id AND
        ((extra.record_type='contact' AND extra.record_id<>?3)
          OR (extra.record_type='opportunity' AND extra.record_id<>?4))
        AND coalesce(${utc('extra.linked_at')},'')<=?5) AS ambiguous
    FROM signal_links deal JOIN signals s ON s.id=deal.signal_id
    JOIN signal_links person ON person.signal_id=s.id AND person.record_type='contact' AND person.record_id=?3
    JOIN visible_contacts c ON c.id=person.record_id
    JOIN opportunity_contacts oc ON oc.contact_id=c.id AND oc.opportunity_id=deal.record_id
    WHERE deal.record_type='opportunity' AND deal.record_id=?4 AND s.type='email.replied'
      AND ${utc('oc.created_at')}<=?5 AND ${utc('person.linked_at')}<=?5 AND ${utc('deal.linked_at')}<=?5
      AND ${utc('s.received_at')}<=?5 AND ${utc('s.created_at')}<=?5
      AND NOT EXISTS (SELECT 1 FROM signal_links l WHERE l.signal_id=s.id AND NOT EXISTS (
        SELECT 1 FROM visible v WHERE v.kind=l.record_type AND v.id=l.record_id))
  ), checked AS (
    SELECT *,count(*) OVER (PARTITION BY received) AS peers,
      max(occurred) OVER (ORDER BY received GROUPS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS earlier,
      min(occurred) OVER (ORDER BY received GROUPS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS later
    FROM candidates
  )
  SELECT * FROM checked WHERE id>?6 ORDER BY id LIMIT ?7`;

interface Candidate {
  id:string; received:string; occurred:string|null; peers:number; earlier:string|null; later:string|null; ambiguous:number;
}

export async function replyPage(bindings:PlatformBindings,ctx:ToolContext,args:Record<string,unknown>,asOf:string) {
  const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
  const graph = new GraphRecords(bindings.DB,access,domainEventStatements);
  const {contact_id,opportunity_id} = args, limit = Number(args.limit??25);
  const {results} = await graph.read<Candidate>(actor,replies,
    [actor.tenantId,actor.workspaceId,contact_id,opportunity_id,asOf,args.after_signal_id??'',limit+1]);
  const signals = results.slice(0,limit).map(({received,occurred,peers,earlier,later,ambiguous,...row})=>({
    ...row,ambiguousLinks:Boolean(ambiguous),receiptTied:peers>1,
    occurrenceOrder:!occurred ? 'unknown' : (earlier && earlier>occurred) || (later && later<occurred)
      ? 'disagrees' : 'no_observed_inversion',
  }));
  return {...observation(asOf),opportunity_id,contact_id,signals,
    next_signal_id:results.length>limit ? signals.at(-1)!.id : null,order:'id_only',chronologyComplete:false};
}
