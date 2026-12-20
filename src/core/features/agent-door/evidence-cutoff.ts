import {z} from 'zod';
import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import {refused} from './answers';

// Same precision and observation clock as forms.submissions.cohort.
const instant = z.iso.datetime().regex(/T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/);
export const asOfInput = {
  type:'string',maxLength:24,
  description:'Inclusive UTC observation time through now, with seconds and up to three fractional digits (Z).',
} as const;

export function cutoff(value:unknown,ctx:ToolContext) {
  if (value===undefined) return;
  const parsed = instant.safeParse(value);
  if (!parsed.success || Date.parse(parsed.data)>ctx.now()) throw refused('invalid_arguments',{field:'asOf'});
  return new Date(parsed.data).toISOString();
}

export const observation = (asOf:string) => ({
  asOf,coverage:{complete:false,reason:'retained_records_only',visibility:'workspace'},
});

// Validate stored UTC clocks before ordering or paging. SQLite also accepts
// dates without times, offsets and impossible dates that normalize into March.
export const utc = (column:string) => `CASE WHEN
  substr(${column},1,19)=strftime('%Y-%m-%dT%H:%M:%S',${column},'+0 seconds')
  AND (substr(${column},20)='Z' OR substr(${column},20) GLOB '.[0-9]Z'
    OR substr(${column},20) GLOB '.[0-9][0-9]Z' OR substr(${column},20) GLOB '.[0-9][0-9][0-9]Z')
  THEN strftime('%Y-%m-%dT%H:%M:%fZ',${column}) END`;

// A cutoff never grants past access. Check the current workspace, parents
// and deal participants in the same fenced read as the evidence.
export const visibleRecords = (tenant:string,workspace:string) => `
workspace_records AS NOT MATERIALIZED (
  SELECT kind,id FROM graph_records WHERE tenant_id=${tenant} AND workspace_id=${workspace}
    AND visibility='workspace' AND retired_into_id IS NULL
),
visible_contacts AS NOT MATERIALIZED (
  SELECT c.id,c.contactability FROM contacts c JOIN workspace_records r ON r.kind='contact' AND r.id=c.id
  WHERE c.company_id IS NULL OR EXISTS (SELECT 1 FROM workspace_records g WHERE g.kind='company' AND g.id=c.company_id)
),
visible AS NOT MATERIALIZED (
  SELECT kind,id FROM workspace_records WHERE kind='company'
  UNION ALL SELECT 'contact',id FROM visible_contacts
  UNION ALL SELECT r.kind,r.id FROM opportunities o JOIN workspace_records r ON r.kind='opportunity' AND r.id=o.id
  WHERE (o.company_id IS NULL OR EXISTS (SELECT 1 FROM workspace_records g WHERE g.kind='company' AND g.id=o.company_id))
    AND NOT EXISTS (SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=o.id
      AND NOT EXISTS (SELECT 1 FROM visible_contacts c WHERE c.id=oc.contact_id))
)`;
