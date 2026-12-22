import type {ToolContext} from '../../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../../platform/assets';
import {payloadHash} from '../../../platform/source-security';
import {createId} from '../../../shared/ids';
import {AgentAccess,agentDatabase} from '../../agent-door/native-access';
import {nativeAuthority} from '../../delegation/native-authority';
import {IngestionRepository} from '../../ingestion/repository';
import {leadSupplySourceId} from '../../ingestion/source-authority';
import type {SignalTarget} from '../../ingestion/linking-repository';
import {RecordsRepository} from '../../records/repository';
import {companyDomainKey,contactEmailKey} from '../../records/identity';
import {suppressionHashes,suppressionPredicate} from '../../records/suppression';
import {check} from '../../access/errors';
import {ProspectEvidence} from '../evidence';
import {parse} from '../evidence/model';
import {leadSignalType} from './supply';
import {addLeadsInput,defaultClaimDays,leadInput,type LeadInput,type LeadOutcome,type LeadSource} from './model';

const day = 86_400_000;

function bareDomain(value:string|undefined) {
  if (!value) return undefined;
  const host = value.trim().toLowerCase().replace(/^[a-z]+:\/\//,'').split(/[/?#]/)[0]!.replace(/^www\./,'');
  return host || undefined;
}

/** Brings leads from a source the agent chose into the CRM as prospect cases.
 * Each new lead is a company (linked by domain key when Orbit already knows it),
 * the person when known, an open deal the seller owns, the saved selection, an
 * immutable signal naming the source and its as-of time, and claims citing it. */
export class LeadIntake {
  private constructor(
    private readonly bindings:PlatformBindings,
    private readonly ctx:ToolContext,
    private readonly db:D1Database,
    private readonly operatorId:string,
    private readonly evidence:ProspectEvidence,
    private readonly freeMail:string[],
    private readonly stageId:string,
    private readonly source:LeadSource,
  ) {}

  static async add(bindings:PlatformBindings, ctx:ToolContext, raw:unknown) {
    const {source,leads,stageId} = parse(addLeadsInput,raw);
    const now = new Date(ctx.now()).toISOString();
    check(source.asOf<=now,'Give the source an as-of time at or before now.');
    await nativeAuthority(bindings.DB,ctx.person.id);
    const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
    if (actor.principal.kind!=='operator') check(false,'A seller must sponsor lead intake.');
    const evidence = await ProspectEvidence.forAgent(bindings,ctx);
    const settings = await bindings.DB.prepare('SELECT free_mail_domains_json FROM workspace_settings').first<{free_mail_domains_json:string}>();
    const stage = stageId ?? await bindings.DB.prepare(`SELECT s.id FROM pipeline_stages s
      JOIN pipeline_stage_rules r ON r.stage_id=s.id JOIN pipelines p ON p.id=r.pipeline_id
      ORDER BY p.is_default DESC,s.position LIMIT 1`).first<string>('id');
    check(stage,'Orbit has no pipeline stage for a new deal.');
    const intake = new LeadIntake(bindings,ctx,agentDatabase(bindings.DB,access,actor,ctx),
      (actor.principal as {operatorId:string}).operatorId,evidence,JSON.parse(settings?.free_mail_domains_json??'[]'),stage!,source);
    const seen = new Set<string>(), results:LeadOutcome[] = [];
    for (const [index,lead] of leads.entries()) {
      const partial:LeadOutcome = {index,outcome:'failed'};
      try {
        results.push(await intake.one(index,lead,seen,partial));
      } catch (error) {
        results.push({...partial,outcome:'failed',reason:error instanceof Error ? error.message : String(error)});
      }
    }
    const counts = Object.fromEntries(['added','existing','duplicate','suppressed','refused','failed']
      .map(outcome=>[outcome,results.filter(item=>item.outcome===outcome).length]));
    return {source,receivedAt:now,counts,results};
  }

  private async one(index:number, raw:unknown, seen:Set<string>, partial:LeadOutcome):Promise<LeadOutcome> {
    const parsed = leadInput.safeParse(raw);
    if (!parsed.success) return {index,outcome:'refused',reason:parsed.error.issues.map(issue=>`${issue.path.join('.')||'lead'}: ${issue.message}`)[0]};
    const lead = parsed.data, email = lead.person?.email?.trim().toLowerCase();
    if (lead.eligibility && !email) return {index,outcome:'refused',reason:'Email eligibility needs the person’s email address.'};
    const domain = bareDomain(lead.company.domain) ?? (email ? email.split('@')[1] : undefined);
    const domainKey = companyDomainKey(domain,this.freeMail), emailKey = contactEmailKey(email);
    const identity = emailKey ? `email:${emailKey}` : domainKey ? `domain:${domainKey}` : `name:${lead.company.name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')}`;
    const eventId = 'lead:'+(await payloadHash(`${this.source.name.normalize('NFKC').toLowerCase().trim()}|${identity}`)).slice(0,40);
    if (seen.has(eventId)) return {index,outcome:'duplicate',reason:'Repeated earlier in this call.'};
    seen.add(eventId);

    const db = this.bindings.DB;
    const prior = await db.prepare(`SELECT s.id,
        (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='company') AS companyId,
        (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='contact') AS contactId,
        (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='opportunity') AS opportunityId
      FROM signals s WHERE s.source_id=? AND s.source_event_id=?`).bind(leadSupplySourceId,eventId)
      .first<{id:string;companyId:string|null;contactId:string|null;opportunityId:string|null}>();
    if (prior) return {index,outcome:'duplicate',reason:'Already added from this source.',leadId:prior.id,
      ...(prior.companyId?{companyId:prior.companyId}:{}),...(prior.contactId?{contactId:prior.contactId}:{}),...(prior.opportunityId?{opportunityId:prior.opportunityId}:{})};

    if (email) {
      const tokens = await suppressionHashes(db,email);
      if (await db.prepare(`SELECT 1 WHERE ${suppressionPredicate(tokens,true)}`).first())
        return {index,outcome:'suppressed',reason:'This address asked not to be contacted, or was erased. Nothing was stored.'};
      const known = await db.prepare(`SELECT c.id,c.company_id,c.contactability FROM contacts c WHERE c.id IN(
          SELECT id FROM contacts WHERE email_key=? UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?)`)
        .bind(emailKey,emailKey).first<{id:string;company_id:string|null;contactability:string}>();
      if (known?.contactability==='do_not_contact') return {index,outcome:'suppressed',reason:'This person is marked do-not-contact.',contactId:known.id};
      if (known) return {index,outcome:'existing',reason:'This person is already in the CRM.',contactId:known.id,...(known.company_id?{companyId:known.company_id}:{})};
    }

    const records = new RecordsRepository(this.db);
    const create = async (kind:'company'|'contact'|'opportunity', record:Record<string,unknown>) => {
      const plan = await records.prepareSave(kind,record,this.operatorId,undefined,{ordinaryEdit:true});
      await this.db.batch(plan.statements);
      return plan.id;
    };
    const matched = await this.company(lead,domainKey);
    const companyId = partial.companyId = matched ?? await create('company',{name:lead.company.name,primary_domain:domainKey??null});
    const candidate = await db.prepare('SELECT contact_id,revision FROM prospect_candidates WHERE company_id=?').bind(companyId).first<{contact_id:string|null;revision:number}>();
    if (!lead.person && candidate) return {index,outcome:'existing',reason:'This company is already a prospect case.',companyId};
    const contactId = lead.person ? partial.contactId = await create('contact',{
      name:lead.person.name??null,email:email??null,job_title:lead.person.jobTitle??null,company_id:companyId,
    }) : null;
    const selectable = !candidate?.contact_id;
    const opportunityId = contactId && selectable ? partial.opportunityId = await create('opportunity',{
      title:lead.dealTitle??lead.company.name,stage_id:this.stageId,owner_id:this.operatorId,value_cents:0,
      company_id:companyId,contact_ids:[contactId],primary_contact_id:contactId,
    }) : null;
    let revision = candidate?.revision ?? 0;
    if (selectable) revision = (await this.evidence.saveSelection({companyId,contactId,opportunityId,expectedRevision:revision})).revision;
    const leadId = partial.leadId = await this.signal(eventId,lead,{companyId,contactId,opportunityId});
    if (!selectable) return {index,outcome:'added',companyId,contactId:contactId!,leadId,selected:false,firstEmailEvidenceId:null,
      reason:'The company already has a selected person. This person was added to it; use orbit.prospects.select to switch.'};

    const expires = (given?:string) => given ?? new Date(Date.parse(this.source.asOf)+defaultClaimDays*day).toISOString();
    const claim = async (dimension:'fit'|'email_eligibility', value:string, link:'company'|'contact', basis:'observed'|'inferred', note:string, expiresAt:string) => {
      const saved = await this.evidence.recordClaim({companyId,expectedRevision:revision,dimension,value,note,expiresAt,
        source:{kind:'signal',id:leadId,link,basis}});
      revision = saved.revision;
      return saved.claimId;
    };
    const claims:NonNullable<LeadOutcome['claims']> = {};
    claims.fit = await claim('fit',lead.fit.value,'company',lead.fit.basis??'inferred',lead.fit.reason,expires(lead.fit.expiresAt));
    if (lead.eligibility && contactId) claims.email_eligibility = await claim('email_eligibility',lead.eligibility.value,'contact','observed',lead.eligibility.basis,expires(lead.eligibility.expiresAt));
    const ready = lead.fit.value==='fit' && lead.eligibility?.value==='supports' && opportunityId;
    return {index,outcome:'added',companyId,...(contactId?{contactId}:{}),...(opportunityId?{opportunityId}:{}),leadId,selected:true,claims,
      firstEmailEvidenceId:ready ? claims.email_eligibility! : null,
      ...(lead.fit.value==='fit' && opportunityId && !lead.eligibility ? {next:email
        ? `A first email needs a reason this person may be emailed. When you have one, call orbit.prospects.record_claim with companyId ${companyId}, expectedRevision ${revision}, dimension email_eligibility, value supports, the source you saw it in and expiresAt. Its claimId is the evidence_id orbit.prospects.contact takes.`
        : 'This person has no email address, so there is no first email to send yet.'} : {})};
  }

  /** PROSPECT-001: an existing company is linked by its domain key, or by its
   * exact name when the lead has no domain and only one company has it. */
  private async company(lead:LeadInput, domainKey:string|null) {
    const db = this.bindings.DB;
    if (domainKey) return db.prepare(`SELECT id FROM companies WHERE primary_domain_key=?
      UNION SELECT survivor_id FROM record_aliases WHERE record_type='company' AND identity_key=? LIMIT 1`).bind(domainKey,domainKey).first<string>('id');
    const named = (await db.prepare('SELECT id FROM companies WHERE lower(trim(name))=lower(trim(?)) LIMIT 2').bind(lead.company.name).all<{id:string}>()).results;
    return named.length===1 ? named[0]!.id : null;
  }

  /** The lead's provenance: an immutable signal on the native lead-supply source. */
  private async signal(eventId:string, lead:LeadInput, ids:{companyId:string;contactId:string|null;opportunityId:string|null}) {
    const at = new Date(this.ctx.now()).toISOString(), id = createId(Date.parse(at));
    const source = this.source;
    // No personal detail is kept here: the person's own fields live on the contact, which erasure removes.
    const payload = JSON.stringify({source:{name:source.name,kind:source.kind??null,url:source.url??null,asOf:source.asOf},
      // Bind the original target in the same immutable signal as its links.
      // Delivery identity never replaces the source/person deduplication key.
      ...(lead.deliveryKey ? {delivery:{key:lead.deliveryKey,...ids}} : {}),
      fit:{value:lead.fit.value,reason:lead.fit.reason},eligibility:lead.eligibility?{value:lead.eligibility.value,basis:lead.eligibility.basis}:null});
    const event = {eventId,type:leadSignalType,subject:`Lead from ${source.name}`,occurredAt:source.asOf,record:{type:'company' as const,id:ids.companyId}};
    const targets:SignalTarget[] = [
      {type:'company',id:ids.companyId,basis:'Added from lead source'},
      ...(ids.contactId?[{type:'contact' as const,id:ids.contactId,basis:'Added from lead source'}]:[]),
      ...(ids.opportunityId?[{type:'opportunity' as const,id:ids.opportunityId,basis:'Added from lead source'}]:[]),
    ];
    await this.db.batch([
      this.db.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Lead supply','lead_supply',1,?,?)").bind(leadSupplySourceId,at,at),
      this.db.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id,leadSupplySourceId,eventId,leadSignalType,event.subject,source.asOf,at,await payloadHash(payload),'observed','Added from lead source',at,payload),
      // updated_at versions the source for every cited claim. Intake only changes its activity.
      this.db.prepare('UPDATE signal_sources SET last_accepted_at=? WHERE id=?').bind(at,leadSupplySourceId),
      ...await new IngestionRepository(this.db).linkStatements(id,event,targets,this.operatorId,at,'operator','Lead supply'),
    ]);
    return id;
  }
}
