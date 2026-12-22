import type {ResourceContext, ToolContext} from '../../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../../platform/assets';
import {systemClock,type Clock} from '../../../platform/clock';
import type {ActorContext, NativeOperator} from '../../../shared/expansion-contracts';
import {createId} from '../../../shared/ids';
import {AccessError,check,deny} from '../../access/errors';
import {fullOperatorFence,isFullOperator} from '../../access/identity-class';
import {AccessService} from '../../access/service';
import {AgentAccess,agentDatabase} from '../../agent-door/native-access';
import {audit,RecordError} from '../../records/shared';
import {
  claimInput,detailInput,parse,prospectDimensions,selectionInput,shortlistInput,withdrawalInput,
  type EvidenceAnchor,type ProspectDimension
} from './model';
import {
  activeSignals,claimStates,draftReferences,evidenceContext,oneCandidate,targetQuery,type CandidateRow,type ClaimRow,type NativeSignal
} from './queries';
import {leadSupplySourceId} from '../../ingestion/source-authority';
import {interestSignalType,interestSql,leadSignalType,supplyDetailsSql,supplyMeaning,supplySql,supplyTotals,type SuppliedLead,type SupplyRow} from '../leads/supply';
import {deliveryInput} from '../leads/model';
import {deliverySql,deliveryResult,type DeliveryRow} from '../leads/delivery';

export const prospectEvidenceScopes = {read:'prospects:read',write:'prospects:write'} as const;
const claimPageSize = 40;

interface ClaimTarget {
  revision:number;
  record_version:string|null;
  live_contact_id:string|null;
  live_opportunity_id:string|null;
  signal_version:string|null;
  occurredAt:string|null;
  confidence:'observed'|'inferred'|null;
}
interface ClaimSummary {dimension:ProspectDimension;fresh:number;distinct_values:number}

/** What the fresh email_eligibility claims say, or that nobody recorded any. No stop is not a permission. */
type EmailBasis = 'nothing_recorded'|'basis_recorded'|'concern_recorded'|'conflict';

function candidate(row:CandidateRow, basis:EmailBasis) {
  const emailPermission = !row.live_contact_id ? 'needs_exact_contact'
    : row.contactability==='do_not_contact' ? 'do_not_contact'
    : !row.has_email ? 'missing_email' : basis;
  return {
    company:{id:row.company_id,name:row.company_name,ownerId:row.company_owner_id},
    revision:row.revision,
    createdAt:row.created_at,
    updatedAt:row.updated_at,
    selection:{contactId:row.contact_id,opportunityId:row.opportunity_id},
    contact:row.live_contact_id && {id:row.live_contact_id,name:row.contact_name,jobTitle:row.job_title},
    opportunity:row.live_opportunity_id && {
      id:row.live_opportunity_id,title:row.opportunity_title,lifecycle:row.lifecycle,ownerId:row.opportunity_owner_id
    },
    emailPermission
  };
}

function claim(row:ClaimRow) {
  const link:EvidenceAnchor = row.contact_id ? 'contact' : row.opportunity_id ? 'opportunity' : 'company';
  return {
    id:row.id,dimension:row.dimension,value:row.value,note:row.note,basis:row.basis,
    record:{kind:link,id:row.contact_id??row.opportunity_id??row.company_id},
    source:row.signal_id ? {kind:'signal',id:row.signal_id,link}
      : {kind:'external',url:row.source_url,version:row.source_version},
    observedAt:row.observed_at,expiresAt:row.expires_at,recordedAt:row.recorded_at,recordedBy:row.recorded_by,
    freshness:row.stale_reason ? 'stale' : 'fresh',staleReason:row.stale_reason,invalidatedAt:row.invalidated_at
  };
}

/** The admitted native session or the existing agent door supplies authority.
 * Evidence has no path to contact permission changes, outbound work or providers. */
export class ProspectEvidence {
  private constructor(
    private readonly db:D1Database,
    private readonly access:AccessService,
    private readonly actor:ActorContext,
    private readonly clock:Clock,
    private readonly writer:D1Database|null,
    private readonly canRead:boolean
  ) {}

  static async forOperator(db:D1Database, operator:NativeOperator, clock:Clock=systemClock) {
    const access = new AccessService(db);
    const scope = await access.originalWorkspace();
    const actor = await access.resolveOperatorContext(operator,scope.workspaceId,crypto.randomUUID());
    if (!await isFullOperator(db,operator.operatorId)) deny('Prospect evidence requires a full operator.');
    access.addDependencyFences(actor,fullOperatorFence(actor),'native-class');
    return new ProspectEvidence(db,access,actor,clock,db,true);
  }

  static async forAgent(bindings:PlatformBindings, ctx:ToolContext|ResourceContext) {
    const access = new AgentAccess(bindings,ctx);
    const actor = await access.fullOperator();
    const canRead = ctx.scopes.includes(prospectEvidenceScopes.read);
    const canWrite = 'now' in ctx && ctx.scopes.includes(prospectEvidenceScopes.write);
    if (!canRead && !canWrite) deny('Prospect evidence scope required.');
    const clock = 'now' in ctx ? {now:()=>new Date(ctx.now())} : systemClock;
    const writer = canWrite ? agentDatabase(bindings.DB,access,actor,ctx) : null;
    return new ProspectEvidence(bindings.DB,access,actor,clock,writer,canRead);
  }

  /** The outreach door reads the cited research without a prospect scope:
   * the send tool admits its own seller authority and never writes evidence. */
  static async forOutreach(bindings:PlatformBindings, ctx:ToolContext) {
    const access = new AgentAccess(bindings,ctx);
    const actor = await access.fullOperator();
    return new ProspectEvidence(bindings.DB,access,actor,{now:()=>new Date(ctx.now())},null,true);
  }

  /** PROSPECT-003: a sourced first touch needs the cited, fresh email
   * eligibility claim on the saved contact and one current fit claim, with
   * neither dimension in conflict. Returns the reason the touch cannot go. */
  async firstTouchBasis(claimId:string) {
    const owner = await this.db.prepare('SELECT company_id FROM prospect_evidence_claims WHERE id=?').bind(claimId).first<string>('company_id');
    if (!owner) return null;
    const asOf = this.clock.now().toISOString();
    const [record,claims] = await this.read(
      this.query(oneCandidate+' SELECT * FROM current_records',owner),
      this.query(oneCandidate+activeSignals+claimStates+` SELECT * FROM claim_states
        WHERE dimension IN ('fit','email_eligibility') AND (stale_reason IS NULL OR id=?) ORDER BY id`,owner,asOf,claimId)
    );
    const row = record!.results[0] as CandidateRow|undefined;
    const rows = claims!.results as ClaimRow[];
    const cited = rows.find(item=>item.id===claimId);
    const fresh = rows.filter(item=>!item.stale_reason);
    const values = (dimension:ProspectDimension) => new Set(fresh.filter(item=>item.dimension===dimension).map(item=>item.value));
    const fit = fresh.filter(item=>item.dimension==='fit' && item.value==='fit');
    const refusal = !row || !cited || cited.dimension!=='email_eligibility' || cited.value!=='supports'
        ? 'Cite a recorded email_eligibility claim with the value supports for the selected contact.'
      : cited.stale_reason ? `The cited eligibility claim is stale (${cited.stale_reason}). Refresh the research before contact.`
      : !row.live_contact_id || cited.contact_id!==row.live_contact_id ? 'The cited claim is not on the currently selected contact.'
      : values('email_eligibility').size>1 ? 'Current email eligibility evidence conflicts. Resolve it before contact.'
      : values('fit').size!==1 || !fit.length ? 'A first touch needs one current fit claim with the value fit and no conflicting claim.'
      : null;
    const used = [cited,...fit].filter(Boolean).map(item=>claim(item!));
    return {
      companyId:owner,contactId:row?.live_contact_id??null,opportunityId:row?.live_opportunity_id??null,
      refusal,claims:used,expiresAt:used.reduce((earliest,item)=>item.expiresAt<earliest ? item.expiresAt : earliest,'9999')
    };
  }

  async readDelivery(raw:unknown) {
    if (!this.canRead) deny('Prospect read scope required.');
    const {sourceName,deliveryKey} = parse(deliveryInput,raw);
    const [matches] = await this.read(this.query(deliverySql,leadSupplySourceId,leadSignalType,interestSignalType,sourceName,deliveryKey));
    return deliveryResult(matches!.results as DeliveryRow[]);
  }

  async list(raw:unknown = {}) {
    if (!this.canRead) deny('Prospect read scope required.');
    const {after,limit,supplyFrom,supplyTo,qualifiedStageId,includeLeads,afterLead,supplyOpportunityId} = parse(shortlistInput,raw);
    const asOf = this.clock.now().toISOString(), from = supplyFrom??null, to = supplyTo??null;
    const query = evidenceContext('SELECT * FROM prospect_candidates WHERE company_id>?');
    const window = [qualifiedStageId??null,leadSupplySourceId,leadSignalType,from,from,to,to];
    const deal = supplyOpportunityId??null;
    const [result,supply,interest,details] = await this.read(
      this.query(query+' SELECT * FROM current_records ORDER BY company_id LIMIT ?',after??'',limit+1),
      this.query(supplySql,...window,asOf,asOf,asOf,asOf),
      this.query(interestSql,leadSupplySourceId,interestSignalType,from,from,to,to),
      ...(includeLeads || afterLead || deal ? [this.query(supplyDetailsSql,...window,afterLead??'',deal,deal,limit+1)] : [])
    );
    const rows = result!.results as CandidateRow[];
    const page = rows.slice(0,limit);
    const bySource = (supply!.results as SupplyRow[]).map(row=>({...row,source:String(row.source)}));
    const leads = details?.results.slice(0,limit) as SuppliedLead[]|undefined;
    const basis = await this.emailBasis(page.map(item=>item.company_id),asOf);
    return {items:page.map(item=>candidate(item,basis(item.company_id))),next:rows.length>limit ? page.at(-1)!.company_id : null,
      supply:{asOf,qualifiedStageId:qualifiedStageId??null,window:{from,to,end:'exclusive'},total:supplyTotals(bySource),bySource,newInterest:interest!.results,meaning:supplyMeaning,
        ...(details && leads ? {leads,nextLead:details.results.length>limit ? leads.at(-1)!.leadId : null} : {})}};
  }

  private async emailBasis(companyIds:string[], asOf:string) {
    const [found] = await this.read(this.query(evidenceContext('SELECT * FROM prospect_candidates WHERE company_id IN(SELECT value FROM json_each(?))')
      +activeSignals+claimStates+` SELECT company_id,min(value) AS lowest,max(value) AS highest FROM claim_states
        WHERE dimension='email_eligibility' AND stale_reason IS NULL GROUP BY company_id`,JSON.stringify(companyIds),asOf));
    const rows = new Map((found!.results as {company_id:string;lowest:string;highest:string}[]).map(row=>[row.company_id,row]));
    return (companyId:string):EmailBasis => {
      const row = rows.get(companyId);
      return !row ? 'nothing_recorded' : row.lowest!==row.highest ? 'conflict' : row.lowest==='supports' ? 'basis_recorded' : 'concern_recorded';
    };
  }

  async readCandidate(raw:unknown) {
    if (!this.canRead) deny('Prospect read scope required.');
    const {companyId,beforeClaim} = parse(detailInput,raw);
    const asOf = this.clock.now().toISOString();
    const sources = oneCandidate+activeSignals;
    const evidence = sources+claimStates;
    const [record,summary,claims,signals,drafts] = await this.read(
      this.query(oneCandidate+' SELECT * FROM current_records',companyId),
      this.query(evidence+` SELECT dimension,COUNT(*) AS fresh,COUNT(DISTINCT comparison_key) AS distinct_values
        FROM claim_states WHERE stale_reason IS NULL GROUP BY dimension`,companyId,asOf),
      this.query(evidence+` SELECT * FROM claim_states WHERE (? IS NULL OR id<?)
        ORDER BY id DESC LIMIT ?`,companyId,asOf,beforeClaim??null,beforeClaim??null,claimPageSize+1),
      this.query(sources+` SELECT id,type,subject,sourceId,sourceEventId,sourceName,occurredAt,receivedAt,confidence,link
        FROM native_signals ORDER BY occurredAt DESC,id,link LIMIT 30`,companyId),
      this.query(oneCandidate+' '+draftReferences,companyId)
    );
    const row = record!.results[0] as CandidateRow|undefined;
    if (!row) throw new RecordError(404,'Prospect candidate is unavailable.');
    const page = (claims!.results as ClaimRow[]).slice(0,claimPageSize);
    const basis = await this.emailBasis([companyId],asOf);
    const counts = new Map((summary!.results as ClaimSummary[]).map(item=>[item.dimension,item]));
    return {
      ...candidate(row,basis(companyId)),asOf,
      evidence:prospectDimensions.map(dimension=>{
        const count = counts.get(dimension);
        return {dimension,status:!count ? 'gap' : count.distinct_values>1 ? 'conflict' : 'current',freshClaims:count?.fresh??0};
      }),
      claims:page.map(claim),
      nextClaim:claims!.results.length>claimPageSize ? page.at(-1)!.id : null,
      nativeSignals:signals!.results as NativeSignal[],
      drafts:(drafts!.results as {id:string;revision:number;isStale:number;store:'opportunity'|'record'}[])
        .map(draft=>({...draft,isStale:Boolean(draft.isStale)}))
    };
  }

  async saveSelection(raw:unknown) {
    this.requireWriter();
    const {companyId,contactId,opportunityId,expectedRevision} = parse(selectionInput,raw);
    const now = this.clock.now().toISOString();
    const chosen = evidenceContext('SELECT ? AS company_id,? AS contact_id,? AS opportunity_id');
    await this.commit('prospect.selection_saved',companyId,expectedRevision+1,now,[
      ...this.guard(`EXISTS(${chosen} SELECT 1 FROM current_records
        WHERE contact_id IS live_contact_id AND opportunity_id IS live_opportunity_id)
        AND COALESCE((SELECT revision FROM prospect_candidates WHERE company_id=?),0)=?`,
      this.actor.tenantId,this.actor.workspaceId,companyId,contactId,opportunityId,companyId,expectedRevision),
      this.db.prepare(`UPDATE prospect_evidence_claims SET invalidated_at=?,invalidation='selection_changed'
        WHERE company_id=? AND invalidation IS NULL
          AND ((contact_id IS NOT NULL AND contact_id IS NOT ?) OR (opportunity_id IS NOT NULL AND opportunity_id IS NOT ?))`)
        .bind(now,companyId,contactId,opportunityId),
      this.db.prepare(`INSERT INTO prospect_candidates(company_id,contact_id,opportunity_id,revision,created_at,updated_at)
        VALUES(?,?,?,1,?,?) ON CONFLICT(company_id) DO UPDATE SET
        contact_id=excluded.contact_id,opportunity_id=excluded.opportunity_id,
        revision=prospect_candidates.revision+1,updated_at=excluded.updated_at`)
        .bind(companyId,contactId,opportunityId,now,now)
    ]);
    return {companyId,revision:expectedRevision+1};
  }

  async recordClaim(raw:unknown) {
    this.requireWriter();
    const input = parse(claimInput,raw);
    const {companyId,expectedRevision,dimension,source,expiresAt} = input;
    const exactContact = dimension==='role' || dimension==='email_eligibility';
    if (exactContact && source.kind==='signal') check(source.link==='contact','Use evidence linked to the exact selected contact.');
    const anchor = source.kind==='signal' ? source.link : exactContact ? 'contact' : 'company';
    const signalId = source.kind==='signal' ? source.id : null;
    const sql = oneCandidate+activeSignals+' '+targetQuery(anchor);
    const [result] = await this.read(this.query(sql,companyId,signalId,source.kind==='signal' ? source.link : null));
    const target = result!.results[0] as ClaimTarget|undefined;
    if (target?.revision!==expectedRevision) throw new AccessError('conflict','Reload the current prospect selection.');
    check(target.record_version,'Choose a current native record for this claim.');
    if (signalId) check(target.signal_version && target.occurredAt && target.confidence,'Choose a current signal linked to this record.');

    const now = this.clock.now().toISOString();
    const observedAt = source.kind==='external' ? source.observedAt : new Date(target.occurredAt!).toISOString();
    const basis = source.basis==='inferred' || target.confidence==='inferred' ? 'inferred' : 'observed';
    check(observedAt<=now && expiresAt>observedAt,'Use an observation at or before now and an expiry after the observation.');
    const id = createId(Date.parse(now));
    const url = source.kind==='external' ? source.url : null;
    const version = source.kind==='external' ? source.version : null;
    const targetBindings = [this.actor.tenantId,this.actor.workspaceId,companyId,signalId,source.kind==='signal' ? source.link : null];
    await this.commit('prospect.claim_recorded',companyId,expectedRevision+1,now,[
      ...this.guard(`EXISTS(SELECT 1 FROM (${sql}) target
        WHERE revision=? AND record_version=? AND signal_version IS ?)
        AND NOT EXISTS(SELECT 1 FROM prospect_evidence_claims WHERE company_id=? AND source_url=?
          AND ((observed_at>? AND dimension=?) OR (observed_at>=? AND source_version<>?)))`,
      ...targetBindings,expectedRevision,target.record_version,target.signal_version,companyId,url,observedAt,dimension,observedAt,version),
      this.db.prepare(`UPDATE prospect_evidence_claims SET invalidated_at=?,invalidation='superseded'
        WHERE company_id=? AND invalidation IS NULL AND
          ((source_url=? AND (dimension=? OR source_version<>?))
            OR (signal_id=? AND dimension=? AND contact_id IS ? AND opportunity_id IS ?))`)
        .bind(now,companyId,url,dimension,version,signalId,dimension,
          anchor==='contact' ? target.live_contact_id : null, anchor==='opportunity' ? target.live_opportunity_id : null),
      this.db.prepare(`INSERT INTO prospect_evidence_claims(
        id,company_id,contact_id,opportunity_id,dimension,value,comparison_key,note,basis,record_version,
        signal_id,signal_version,source_url,source_version,observed_at,expires_at,recorded_at,recorded_by
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
        id,companyId,anchor==='contact' ? target.live_contact_id : null,anchor==='opportunity' ? target.live_opportunity_id : null,
        dimension,input.value,input.value.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),input.note??null,basis,target.record_version,
        signalId,target.signal_version,url,version,observedAt,expiresAt,now,this.operatorId()
      ),
      this.advance(companyId,now)
    ]);
    return {companyId,claimId:id,revision:expectedRevision+1};
  }

  async withdrawClaim(raw:unknown) {
    this.requireWriter();
    const {companyId,claimId,expectedRevision} = parse(withdrawalInput,raw);
    const now = this.clock.now().toISOString();
    await this.commit('prospect.claim_withdrawn',companyId,expectedRevision+1,now,[
      ...this.guard(`EXISTS(${oneCandidate} SELECT 1 FROM current_records WHERE revision=?)
        AND EXISTS(SELECT 1 FROM prospect_evidence_claims
          WHERE company_id=? AND id=? AND invalidation IS NOT 'withdrawn')`,
      this.actor.tenantId,this.actor.workspaceId,companyId,expectedRevision,companyId,claimId),
      this.db.prepare("UPDATE prospect_evidence_claims SET invalidated_at=?,invalidation='withdrawn' WHERE company_id=? AND id=?")
        .bind(now,companyId,claimId),
      this.advance(companyId,now)
    ]);
    return {companyId,claimId,revision:expectedRevision+1};
  }

  private requireWriter() {
    if (!this.writer) deny('Prospect write scope required.');
    return this.writer;
  }
  private operatorId() {
    const principal = this.actor.principal;
    if (principal.kind!=='operator') deny();
    return principal.operatorId;
  }
  private advance(companyId:string,at:string) {
    return this.db.prepare('UPDATE prospect_candidates SET revision=revision+1,updated_at=? WHERE company_id=?').bind(at,companyId);
  }
  private guard(condition:string,...bindings:unknown[]) {
    const id = crypto.randomUUID();
    return [
      this.db.prepare(`INSERT INTO access_write_guards VALUES(?,CASE WHEN ${condition} THEN 1 ELSE 0 END)`).bind(id,...bindings),
      this.db.prepare('DELETE FROM access_write_guards WHERE id=?').bind(id)
    ];
  }
  private query(sql:string,...bindings:unknown[]) {
    return this.db.prepare(sql).bind(this.actor.tenantId,this.actor.workspaceId,...bindings);
  }
  private fences(mode:'read'|'write') {
    return this.access.fence(this.actor,mode).map(statement=>this.db.prepare(statement.sql).bind(...statement.bindings));
  }
  private async read(...statements:D1PreparedStatement[]) {
    const fences = this.fences('read');
    try {
      return (await this.db.batch([...fences,...statements])).slice(fences.length);
    } catch (error) {
      if (/CHECK constraint failed/.test(String(error))) deny('Prospect evidence access changed.');
      throw error;
    }
  }
  private async commit(action:string,companyId:string,revision:number,at:string,statements:D1PreparedStatement[]) {
    const writer = this.requireWriter();
    const receipt = audit(this.db,this.operatorId(),action,'company',companyId,{revision},at);
    try {
      // The agent adapter includes its own transactional authority and native attribution.
      await writer.batch([...(writer===this.db ? this.fences('write') : []),...statements,receipt]);
    } catch (error) {
      if (/CHECK constraint failed|UNIQUE constraint failed|FOREIGN KEY constraint failed/.test(String(error))) {
        throw new AccessError('conflict','The prospect, cited records or authority changed. Reload before saving.');
      }
      throw error;
    }
  }
}
