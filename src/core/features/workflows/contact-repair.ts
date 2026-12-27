import {eraseTimelineContacts,lastErasure,unavailableContact} from '../records/erasure-identity';
import {repairContactEventKeys} from '../agent-door/contact-erasure';
import {stopRepeatedCreations} from './legacy-creations';
import {eraseContactPlans,eraseWorkflowAssociations,lostCondition,planContactSlot,staleVersion,stopLostConditions,withdrawVersions} from './contact-references';
import {legacyCopies} from './legacy-copies';
import {eraseWorkflowCopies} from './privacy';

// An old Worker can delete a contact without editing historical deal links.
// It can also write new plans and versions *after* an erasure. Check again
// after either change. The cache holds no contact data and a cold Worker
// always inspects the store, including already stopped and replaced work.
const inspected=new WeakMap<D1Database,string>();
const boundary=`json_array(${lastErasure},
 (SELECT count(*) FROM record_merge_claims WHERE record_type='contact'),
 (SELECT workflow_id||':'||version FROM workflow_versions ORDER BY rowid DESC LIMIT 1))`;

const planIds=(table:string,column='plan_json')=>`SELECT ref.atom FROM ${table} p,json_tree(p.${column}) ref
 WHERE ${planContactSlot('p.'+column)}`;

const orphaned=`WITH snapshots(id) AS (
 SELECT value FROM workflow_event_snapshots s,json_each(s.values_json,'$.contact_ids') WHERE s.record_type='opportunity'
 UNION ALL SELECT json_extract(values_json,'$.primary_contact_id') FROM workflow_event_snapshots WHERE record_type='opportunity'
), plans(id) AS (
 ${planIds('workflow_runs')} UNION ALL ${planIds('workflow_approvals')} UNION ALL ${planIds('workflow_record_writes')}
 UNION ALL ${planIds('workflow_runs','outcome_json')} UNION ALL ${planIds('workflow_steps','result_json')}
), refs(id) AS (
 SELECT id FROM snapshots UNION ALL SELECT id FROM plans
 UNION ALL SELECT value FROM timeline_entries t,json_each(t.payload_json,'$.contactIds')
 WHERE t.source IN('records','workflow')
 UNION ALL SELECT json_extract(r.value,'$.recordId') FROM timeline_entries t,json_each(t.payload_json,'$.relatedRecords') r
 WHERE t.source='workflow' AND json_extract(r.value,'$.recordType')='contact'
)
SELECT DISTINCT id FROM refs WHERE ${unavailableContact}`;

export async function retireMissingContacts(db:D1Database){
 const state=(await db.prepare(`SELECT ${boundary} AS state`).first<string>('state'))!;
 if(inspected.get(db)===state)return;
 const [missing,stale,lost]=await db.batch<{id:string}>([
  db.prepare(orphaned),
  db.prepare(`SELECT 1 FROM workflow_versions WHERE ${staleVersion} LIMIT 1`),
  db.prepare(`SELECT 1 FROM workflow_runs WHERE ${lostCondition} LIMIT 1`)
 ]);
 const ids=new Set(missing.results.map(row=>String(row.id)));
 const statements=[repairContactEventKeys(db),...stopRepeatedCreations(db)];
 if(ids.size){
  statements.push(
   // A paged preview from a previous Worker may hold the old proposal.
   db.prepare(`UPDATE workflow_versions SET preview_id=NULL,preview_json=json_remove(preview_json,'$.review')
    WHERE EXISTS(SELECT 1 FROM json_tree(preview_json,'$.review') WHERE atom IN(SELECT value FROM json_each(?)))`).bind(JSON.stringify([...ids])),
   ...await eraseWorkflowCopies(db,ids,[]),
   ...eraseContactPlans(db,null,JSON.stringify([...ids]),[]),
   ...eraseTimelineContacts(db,ids),...eraseWorkflowAssociations(db,ids));
 }else if(lost.results.length)statements.push(...stopLostConditions(db));
 if(stale.results.length)statements.push(...(await legacyCopies(db)).remember,...withdrawVersions(db,staleVersion));
 // Discovery and the first read must refer to the same store. Fail closed
 // if a concurrent import reinstated a record or a new version appeared.
 await db.batch([db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'workflow_history_fence',NULL
  WHERE ${boundary}<>? OR EXISTS(SELECT 1 FROM contacts WHERE id IN(SELECT value FROM json_each(?)))`)
  .bind(state,JSON.stringify([...ids])),...statements]);
 inspected.set(db,state);
}
