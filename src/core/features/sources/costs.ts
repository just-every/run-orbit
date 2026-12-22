import type {ActorContext,SqlStatement} from '../../shared/expansion-contracts';
import {createId} from '../../shared/ids';
import {AccessError,check,deny} from '../access/errors';
import {fullOperatorFence,isFullOperator} from '../access/identity-class';
import {ScopedMutations} from '../access/mutations';
import {recordedSources} from './evidence';
import {correctCost,currentCosts,listCosts,parse,recordCost,sourceKey,type CostKind} from './model';
import {localDay} from './weeks';

interface CostRow {
  id:string; revision:number; kind:CostKind; source:string|null; source_key:string|null; opportunity_id:string|null;
  incurred_on:string; amount_cents:number; currency:string; note:string|null; removed:number; reason:string|null;
  recorded_at:string; recorded_by:string|null; deal_title:string|null;
}

export interface CostEntry {
  id:string; revision:number; kind:CostKind; source:string|null; opportunityId:string|null; dealTitle:string|null;
  incurredOn:string; amountCents:number; currency:string; note:string|null; removed:boolean; reason:string|null;
  recordedAt:string; recordedBy:string|null;
}

// The native audit row already carries the agent's label and follows operator erasure.
const described = (from:string) => `SELECT c.*,o.title AS deal_title,COALESCE((SELECT json_extract(a.details_json,'$.preparedBy.label')
  FROM audit_entries a WHERE a.entity_type='cost_entry' AND a.entity_id=c.id AND json_extract(a.details_json,'$.revision')=c.revision),p.display_name) AS recorded_by
  FROM (${from}) c LEFT JOIN operators p ON p.id=c.actor_id LEFT JOIN opportunities o ON o.id=c.opportunity_id`;

const entry = (row:CostRow):CostEntry => ({
  id:row.id,revision:row.revision,kind:row.kind,source:row.source,opportunityId:row.opportunity_id,dealTitle:row.deal_title,
  incurredOn:row.incurred_on,amountCents:row.amount_cents,currency:row.currency,note:row.note,removed:row.removed===1,
  reason:row.reason,recordedAt:row.recorded_at,recordedBy:row.recorded_by,
});

/** A job cost comes off the deal's value, and Orbit holds deal values in the workspace currency. */
const sameMoney = (kind:CostKind, given:string|undefined, workspace:string) => check(kind==='spend' || !given || given===workspace,
  `Deal values are in ${workspace}, so give the job cost in ${workspace}. Spend can be in any currency.`);

/** Every full operator reads and records costs. A collaborator's grants never reach them. */
export async function admitFullOperator(store:ScopedMutations, context:ActorContext) {
  const current = await store.access.refreshContext(context);
  if (current.principal.kind!=='operator' || !await isFullOperator(store.db,current.principal.operatorId)) deny('Costs and source results need a full operator.');
  store.access.addDependencyFences(current,fullOperatorFence(current),'native-class');
  return {context:current,operatorId:current.principal.operatorId};
}

export async function workspaceMoney(db:D1Database) {
  const row = await db.prepare("SELECT timezone,currency FROM workspace_settings WHERE id='workspace'").first<{timezone:string;currency:string}>();
  if (!row) throw new AccessError('prerequisite','Finish workspace setup first.');
  return row;
}

export class CostLedger extends ScopedMutations {
  async record(actor:ActorContext, raw:unknown, now=Date.now()) {
    const input = parse(recordCost,raw), {context,operatorId} = await admitFullOperator(this,actor);
    const workspace = await workspaceMoney(this.db);
    check(input.incurredOn<=localDay(now,workspace.timezone),'Record a cost once it has been spent. That date is still ahead.');
    if (input.opportunityId) await this.deal(input.opportunityId);
    sameMoney(input.kind,input.currency,workspace.currency);
    const row = {id:createId(now),revision:1,kind:input.kind,source:input.source??null,opportunityId:input.opportunityId??null,
      incurredOn:input.incurredOn,amountCents:input.amountCents,currency:input.currency??workspace.currency,note:input.note??null,removed:false,reason:null};
    await this.commit(context,this.statements(row,operatorId,now));
    return {entry:(await this.one(context,row.id))!,...(row.source ? await this.match(row.source,row.id,row.incurredOn,row.currency) : {})};
  }

  /** A correction appends a revision. The entry it replaces stays in the history. */
  async correct(actor:ActorContext, raw:unknown, expectedRevision?:number, now=Date.now()) {
    const input = parse(correctCost,raw), {context,operatorId} = await admitFullOperator(this,actor);
    const before = await this.one(context,input.id);
    if (!before) deny('Cost entry is unavailable.');
    if (expectedRevision!==undefined && expectedRevision!==before.revision) throw new AccessError('conflict','The entry changed since you read it.');
    check(input.source===undefined || before.kind==='spend','A job cost belongs to its deal and has no source.');
    const {timezone,currency} = await workspaceMoney(this.db);
    sameMoney(before.kind,input.currency,currency);
    const row = {id:before.id,revision:before.revision+1,kind:before.kind,source:input.source??before.source,opportunityId:before.opportunityId,
      incurredOn:input.incurredOn??before.incurredOn,amountCents:input.amountCents??before.amountCents,currency:input.currency??before.currency,
      note:input.note===undefined ? before.note : input.note,removed:input.removed??before.removed,reason:input.reason};
    check(row.incurredOn<=localDay(now,timezone),'Record a cost once it has been spent. That date is still ahead.');
    await this.commit(context,this.statements(row,operatorId,now));
    return {entry:(await this.one(context,row.id))!,previous:before,
      ...(row.source ? await this.match(row.source,row.id,row.incurredOn,row.currency) : {})};
  }

  async list(actor:ActorContext, raw:unknown) {
    const input = parse(listCosts,raw), {context} = await admitFullOperator(this,actor), limit = input.limit??50;
    if (input.id) {
      const history = (await this.read<CostRow>(context,described('SELECT * FROM cost_entries WHERE id=?')+' ORDER BY c.revision DESC',[input.id])).results;
      if (!history.length) deny('Cost entry is unavailable.');
      return {items:[entry(history[0]!)],history:history.map(entry),next:null};
    }
    const rows = (await this.read<CostRow>(context,described(`SELECT * FROM (${currentCosts}) WHERE (?1 IS NULL OR kind=?1)
      AND (?2 IS NULL OR source_key=?2) AND (?3 IS NULL OR opportunity_id=?3) AND (?4 IS NULL OR incurred_on>=?4)
      AND (?5 IS NULL OR incurred_on<=?5) AND (?6=1 OR removed=0) AND (?7 IS NULL OR id<?7) ORDER BY id DESC LIMIT ?8`)+' ORDER BY c.id DESC',
      [input.kind??null,input.source ? sourceKey(input.source) : null,input.opportunityId??null,input.from??null,input.through??null,
        input.includeRemoved ? 1 : 0,input.before??null,limit+1])).results;
    return {items:rows.slice(0,limit).map(entry),next:rows.length>limit ? rows[limit-1]!.id : null};
  }

  async revision(actor:ActorContext, id:string) {
    const {context} = await admitFullOperator(this,actor), row = await this.one(context,id);
    if (!row) deny('Cost entry is unavailable.');
    return row.revision;
  }

  private async one(context:ActorContext, id:string) {
    const row = (await this.read<CostRow>(context,described(`SELECT * FROM (${currentCosts}) WHERE id=?`),[id])).results[0];
    return row ? entry(row) : null;
  }

  private async deal(id:string) {
    if (!await this.db.prepare('SELECT 1 FROM opportunities WHERE id=?').bind(id).first()) deny('Opportunity is unavailable.');
  }

  /** Spend under a name no lead carries would read as a source that brings nothing.
   * Say so at once, with the names leads do carry, and point out a likely repeat. */
  private async match(source:string, id:string, day:string, currency:string) {
    const key = sourceKey(source), names = await recordedSources(this.db), seen = names.some(name => sourceKey(name)===key);
    const sameDay = await this.db.prepare(`SELECT count(*) AS n FROM (${currentCosts}) WHERE kind='spend' AND removed=0
      AND source_key=? AND incurred_on=? AND currency=? AND id<>?`).bind(key,day,currency,id).first<number>('n');
    return {leadsRecorded:seen,otherEntriesSameDay:sameDay??0,...(seen ? {} : {sourcesWithLeads:names.slice(0,25)})};
  }

  private statements(row:{id:string;revision:number;kind:CostKind;source:string|null;opportunityId:string|null;incurredOn:string;
    amountCents:number;currency:string;note:string|null;removed:boolean;reason:string|null}, operatorId:string, now:number):SqlStatement[] {
    const at = new Date(now).toISOString();
    return [
      {sql:`INSERT INTO cost_entries(id,revision,kind,source,source_key,opportunity_id,incurred_on,amount_cents,currency,note,removed,reason,actor_id,recorded_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,bindings:[row.id,row.revision,row.kind,row.source,row.source ? sourceKey(row.source) : null,row.opportunityId,
        row.incurredOn,row.amountCents,row.currency,row.note,row.removed ? 1 : 0,row.reason,operatorId,at]},
      {sql:"INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES(?,?,?,'cost_entry',?,?,?)",
        bindings:[createId(now),operatorId,row.revision===1 ? 'cost.recorded' : row.removed ? 'cost.removed' : 'cost.corrected',row.id,JSON.stringify({revision:row.revision}),at]},
    ];
  }
}
