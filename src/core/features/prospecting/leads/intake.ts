import {inputMailboxes,intakePrivacy} from '../../records/intake-privacy';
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
import {freeMailDomains} from '../../records/public-mail-domains';
import {suppressionHashes,suppressionPredicate} from '../../records/suppression';
import {check} from '../../access/errors';
import {ProspectEvidence} from '../evidence';
import {parse} from '../evidence/model';
import {interestSignalType,leadSignalType} from './supply';
import {schemas} from '../../records/schema';
import {CompanyMatcher} from './company-match';
import {foldedText as folded} from './company-name';
import {bareDomain,leftOver} from './left-over';
import {addLeadsInput,defaultClaimDays,leadInput,type LeadInput,type LeadOutcome,type LeadSource,type OpenDeal} from './model';

const day = 86_400_000;
const digits = (value:string) => value.replace(/\D+/g,'').replace(/^00/,'');
const ids = (companyId:string|null, contactId:string|null) => ({...(companyId?{companyId}:{}),...(contactId?{contactId}:{})});

interface KnownContact {id:string;company_id:string|null;contactability:string;name:string|null;phone:string|null;job_title:string|null}
interface Prior {id:string;deliveryKey:string|null;companyId:string|null;contactId:string|null}

/** Brings leads from a source the agent chose into the CRM as prospect cases.
 * Each new lead is a company (linked when Orbit already knows it: company-match.ts),
 * the person when known, an open deal the seller owns, the saved selection, an
 * immutable signal naming the source and its as-of time, and claims citing it.
 * A person Orbit already knows keeps their records; the new interest becomes a
 * signal of its own on their open deals. */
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
    private readonly companies:CompanyMatcher,
  ) {}

  static async add(bindings:PlatformBindings, ctx:ToolContext, raw:unknown) {
    const {source,leads,stageId} = parse(addLeadsInput,raw);
    const now = new Date(ctx.now()).toISOString();
    check(source.asOf<=now,'Give the source an as-of time at or before now.');
    await nativeAuthority(bindings.DB,ctx.person.id);
    const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
    if (actor.principal.kind!=='operator') check(false,'A seller must sponsor lead intake.');
    const screen=await intakePrivacy(bindings.DB);
    check(!screen.marked||!(await screen.matches(inputMailboxes(source))).size,'Remove erased addresses from the source details.');
    const evidence = await ProspectEvidence.forAgent(bindings,ctx);
    const settings = await bindings.DB.prepare('SELECT free_mail_domains_json FROM workspace_settings').first<{free_mail_domains_json:string}>();
    const stage = stageId ?? await bindings.DB.prepare(`SELECT s.id FROM pipeline_stages s
      JOIN pipeline_stage_rules r ON r.stage_id=s.id JOIN pipelines p ON p.id=r.pipeline_id
      ORDER BY p.is_default DESC,s.position LIMIT 1`).first<string>('id');
    check(stage,'Orbit has no pipeline stage for a new deal.');
    const intake = new LeadIntake(bindings,ctx,agentDatabase(bindings.DB,access,actor,ctx),
      (actor.principal as {operatorId:string}).operatorId,evidence,freeMailDomains(settings?.free_mail_domains_json),stage!,source,new CompanyMatcher(bindings.DB));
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
    const erasedRows=results.filter(item=>item.erased).length;
    return {source,receivedAt:now,counts,results,...erasedRows?{erasedRows}:{}};
  }

  private async one(index:number, raw:unknown, seen:Set<string>, partial:LeadOutcome):Promise<LeadOutcome> {
    const parsed = leadInput.safeParse(raw);
    if (!parsed.success) return {index,outcome:'refused',reason:parsed.error.issues.map(issue=>`${issue.path.join('.')||'lead'}: ${issue.message}`)[0]};
    const lead = parsed.data, person = lead.person, email = person?.email?.trim().toLowerCase();
    const privacy=await intakePrivacy(this.db);
    if(privacy.marked&&(await privacy.matches([email??'',...inputMailboxes(lead)])).size)
      return {index,outcome:'suppressed',erased:true,reason:'Left out after erasure. Nothing was stored.'};
    const named = Boolean(person?.name || email || person?.phone);
    if (person && !named) return {index,outcome:'refused',reason:'person: Give a name, an email address or a phone number.'};
    if (!lead.company && !person) return {index,outcome:'refused',reason:'lead: Give a company, a person, or both.'};
    if (lead.eligibility && !email) return {index,outcome:'refused',reason:'Email eligibility needs the person’s email address.'};
    const domain = bareDomain(lead.company?.domain) ?? (email ? email.split('@')[1] : undefined);
    const domainKey = companyDomainKey(domain,this.freeMail), emailKey = contactEmailKey(email);
    // A business address names its company by domain only for a lead that gives no name. A public mailbox names none.
    const given = lead.company?.name, domainOwner = await this.companies.byDomain(domainKey);
    const {company:found,maybe,apart} = await this.companies.find(given,domainKey,domainOwner), matched = found?.id ?? null;
    const another = domainKey && given && domainOwner && matched!==domainOwner.id;
    const companyIdentity = domainKey ? `domain:${domainKey}${another ? `|name:${folded(given)}` : ''}` : `name:${folded(given ?? '')}`;
    const personIdentity = person && !emailKey ? `|person:${person.phone ? digits(person.phone) : folded(person.name!)}` : '';
    const identity = emailKey ? `email:${emailKey}` : companyIdentity+personIdentity;
    const baseId = await this.eventId(identity), keyedId = lead.deliveryKey ? await this.eventId(`${identity}|delivery:${lead.deliveryKey}`) : baseId;
    if (seen.has(keyedId) || (!lead.deliveryKey && seen.has(`any ${baseId}`))) return {index,outcome:'duplicate',reason:'Repeated earlier in this call. To keep two enquiries from one person, give each its own deliveryKey.'};
    seen.add(keyedId).add(`any ${baseId}`);

    const db = this.bindings.DB;
    let known:KnownContact|null = null;
    if (email) {
      const tokens = await suppressionHashes(db,email);
      if (await db.prepare(`SELECT 1 WHERE ${suppressionPredicate(tokens,true)}`).first())
        return {index,outcome:'suppressed',reason:'This address asked not to be contacted, or was erased. Nothing was stored.'};
      known = await db.prepare(`SELECT c.id,c.company_id,c.contactability,c.name,c.phone,c.job_title FROM contacts c WHERE c.id IN(
          SELECT id FROM contacts WHERE email_key=? UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?)`)
        .bind(emailKey,emailKey).first<KnownContact>();
      if (known?.contactability==='do_not_contact') return {index,outcome:'suppressed',reason:'This person is marked do-not-contact.',contactId:known.id};
    }

    // Earlier releases kept a nameless-mailbox person under the company alone.
    const legacyId = personIdentity ? await this.eventId(companyIdentity) : baseId;
    const priors = (await db.prepare(`SELECT s.id,json_extract(s.payload_json,'$.delivery.key') AS deliveryKey,
        (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='company') AS companyId,
        (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='contact') AS contactId
      FROM signals s WHERE s.source_id=? AND s.source_event_id IN(?,?,?) ORDER BY s.received_at,s.id`)
      .bind(leadSupplySourceId,baseId,keyedId,legacyId).all<Prior>()).results;
    const prior = await this.samePerson(priors,lead);
    if (prior) {
      const contactId = known?.id ?? prior.contactId, companyId = known ? known.company_id : prior.companyId;
      const repeat = priors.find(item=>!lead.deliveryKey || item.deliveryKey===lead.deliveryKey);
      if (!repeat) return this.interest(index,keyedId,lead,contactId,companyId,known);
      const deals = await this.deals(contactId,companyId), {notSaved} = (await this.leftOver(lead,companyId,known,deals)).answer;
      return {index,outcome:'duplicate',reason:'Already added from this source. This copy was not kept.',leadId:repeat.id,...ids(companyId,contactId),...deals,...(notSaved ? {notSaved} : {}),
        ...(lead.deliveryKey ? {} : {next:'If this is a new enquiry from the same person, send it again with its own deliveryKey. Orbit then keeps it with its reason.'
          +(notSaved ? ' notSaved holds what this copy gave that differs from the saved records; save what is right with orbit.records.update.' : '')})};
    }
    if (known) return this.interest(index,baseId,lead,known.id,known.company_id,known);

    const contact = person ? {name:person.name ?? (email ? null : person.phone!),email:email??null,phone:person.phone??null,job_title:person.jobTitle??null} : null;
    // Check the person before the company is saved, so a refused lead leaves nothing behind.
    const refused = contact && schemas.contact.safeParse(contact).error?.issues[0];
    if (refused) return {index,outcome:'refused',reason:`person: ${refused.message}`};
    // A domain that several companies use names none of them.
    const companyName = given ?? (domainOwner && !found ? null : domainKey);
    const unsure = maybe.length ? {maybeSameCompany:maybe,reason:apart!+(given ? ' If it is one of maybeSameCompany, set company_id to that id on this person and deal with orbit.records.update.' : '')} : {};
    const candidate = matched ? await db.prepare('SELECT contact_id,revision FROM prospect_candidates WHERE company_id=?').bind(matched).first<{contact_id:string|null;revision:number}>() : null;
    if (!person && candidate) return this.interest(index,baseId,lead,null,matched,null);

    const records = new RecordsRepository(this.db);
    const create = async (kind:'company'|'contact'|'opportunity', record:Record<string,unknown>) => {
      const plan = await records.prepareSave(kind,record,this.operatorId,undefined,{ordinaryEdit:true});
      await this.db.batch([privacy.fence,...plan.statements]);
      return plan.id;
    };
    const companyDeals = matched ? (await this.deals(null,matched)).openDeals : undefined, elsewhere = companyDeals ? {openDeals:companyDeals} : {};
    // Orbit keeps a domain on one company, so another company at a shared domain is saved without it.
    const ownDomain = domainOwner ? null : domainKey;
    const companyId = matched ?? (companyName ? await create('company',{name:companyName,primary_domain:ownDomain}) : null);
    const company = found ?? (companyId ? {id:companyId,name:companyName!,domain:ownDomain} : null);
    if (company) partial.companyId = company.id;
    if (company && !found) await this.companies.saved(company);
    const contactId = contact ? partial.contactId = await create('contact',{...contact,company_id:companyId}) : null;
    const samePhoneContactIds = person?.phone ? await this.samePhone(person.phone,contactId!) : [];
    const samePhone = samePhoneContactIds.length ? {samePhoneContactIds} : {};
    const selectable = Boolean(companyId) && !candidate?.contact_id;
    const opens = contactId && lead.fit.value!=='not_fit' && (selectable || !companyId);
    const dealTitle = opens ? lead.dealTitle??companyName??person!.name??email??person!.phone! : null;
    const opportunityId = opens ? partial.opportunityId = await create('opportunity',{
      title:dealTitle,stage_id:this.stageId,owner_id:this.operatorId,value_cents:0,
      company_id:companyId,contact_ids:[contactId],primary_contact_id:contactId,
    }) : null;
    let revision = candidate?.revision ?? 0;
    if (selectable) revision = (await this.evidence.saveSelection({companyId,contactId,opportunityId,expectedRevision:revision})).revision;
    const leadId = partial.leadId = await this.signal(baseId,leadSignalType,lead,{companyId,contactId,opportunityId},[opportunityId]);
    const left = leftOver(lead,{company,dealTitle});
    if (!companyId) return {index,outcome:'added',contactId:contactId!,opportunityId,leadId,selected:false,firstEmailEvidenceId:null,...samePhone,...unsure,...left.answer,
      next:(maybe.length ? 'A first email needs a company: choose one of maybeSameCompany or create it with orbit.records.create, '
          : 'No company was given and the address does not name one, so none was saved. A first email needs one: create it with orbit.records.create, ')
        + 'set company_id on this contact and deal with orbit.records.update, then choose them with orbit.prospects.select and record why they fit and may be emailed with orbit.prospects.record_claim.'
        + (opportunityId ? '' : ' No deal was opened, because the lead is marked not a fit.')};
    if (!selectable) return {index,outcome:'added',companyId,contactId:contactId!,opportunityId:null,...elsewhere,...samePhone,leadId,selected:false,firstEmailEvidenceId:null,...left.answer,
      reason:`${company!.name} already has a selected person. This person was added to it; use orbit.prospects.select to switch.`,
      next:'No deal was opened for this person. '+(companyDeals
        ? 'openDeals lists the company’s open deals: add this person to one with orbit.records.update (contact_ids), or open their own with orbit.records.create.'
        : 'If they want something of their own, open a deal with orbit.records.create, naming company_id, contact_ids and primary_contact_id.')+left.next};

    const expires = (given?:string) => given ?? new Date(Date.parse(this.source.asOf)+defaultClaimDays*day).toISOString();
    const claim = async (dimension:'fit'|'email_eligibility', value:string, link:'company'|'contact', basis:'observed'|'inferred', note:string, expiresAt:string) => {
      const saved = await this.evidence.recordClaim({companyId,expectedRevision:revision,dimension,value,note,expiresAt,
        source:{kind:'signal',id:leadId,link,basis}});
      revision = saved.revision;
      return saved.claimId;
    };
    const claims:NonNullable<LeadOutcome['claims']> = {};
    if (lead.fit.value!=='unknown') claims.fit = await claim('fit',lead.fit.value,'company',lead.fit.basis??'inferred',lead.fit.reason,expires(lead.fit.expiresAt));
    if (lead.eligibility && contactId) claims.email_eligibility = await claim('email_eligibility',lead.eligibility.value,'contact','observed',lead.eligibility.basis,expires(lead.eligibility.expiresAt));
    const ready = lead.fit.value==='fit' && lead.eligibility?.value==='supports' && opportunityId;
    const record = (dimension:string, value:string) => `call orbit.prospects.record_claim with companyId ${companyId}, expectedRevision ${revision}, dimension ${dimension}, value ${value}, the source you saw it in and expiresAt.`;
    const next = !contactId
        ? 'No deal was opened: Orbit opens one for a person, and this lead names none. When you know who to talk to, send the lead again with the person.'
      : lead.fit.value==='not_fit' ? 'No deal was opened, because the lead is marked not a fit. The company, the person and your reason are kept. If that changes, open a deal with orbit.records.create.'
      : lead.fit.value==='unknown' ? `Whether they fit is unknown, so no fit was recorded. A first email needs one: once you know, ${record('fit','fit or not_fit')}`
      : lead.eligibility ? undefined
      : email ? `A first email needs a reason this person may be emailed. When you have one, ${record('email_eligibility','supports')} Its claimId is the evidence_id orbit.prospects.contact takes.`
      : 'This person has no email address, so there is no first email to send yet.';
    return {index,outcome:'added',companyId,...(contactId?{contactId}:{}),opportunityId,...elsewhere,...samePhone,leadId,selected:true,claims,...unsure,
      ...leftOver(lead,{company,dealTitle,claims}).answer,firstEmailEvidenceId:ready ? claims.email_eligibility! : null,...(next?{next}:{})};
  }

  private async eventId(identity:string) {
    return 'lead:'+(await payloadHash(`${this.source.name.normalize('NFKC').toLowerCase().trim()}|${identity}`)).slice(0,40);
  }

  /** The earlier lead from this source about the same person, or about the company when neither names one. */
  private async samePerson(priors:Prior[], lead:LeadInput) {
    if (!lead.person || lead.person.email) return priors[0];
    for (const prior of priors) {
      const saved = prior.contactId && await this.bindings.DB.prepare('SELECT name,phone FROM contacts WHERE id=?').bind(prior.contactId).first<{name:string|null;phone:string|null}>();
      if (saved && (lead.person.phone ? digits(saved.phone??'')===digits(lead.person.phone) : folded(saved.name??'')===folded(lead.person.name!))) return prior;
    }
    return undefined;
  }

  /** A known person or company asked again: keep who sent it and why, on the deal it belongs to. */
  private async interest(index:number, eventId:string, lead:LeadInput, contactId:string|null, companyId:string|null, known:KnownContact|null):Promise<LeadOutcome> {
    const deals = await this.deals(contactId,companyId), opportunityId = deals.opportunityId;
    const leadId = await this.signal(eventId,interestSignalType,lead,{companyId,contactId,opportunityId},deals.openDeals?.map(deal=>deal.id) ?? []);
    const left = await this.leftOver(lead,companyId,known,deals);
    return {index,outcome:'existing',reason:contactId ? 'This person is already in the CRM. The new interest was kept with its source and reason.'
        : 'This company is already a prospect case. The new interest was kept with its source and reason.',
      ...ids(companyId,contactId),...deals,leadId,...left.answer,
      next:(opportunityId
        ? 'If they want something else, open a second deal with orbit.records.create, kind opportunity'
        : 'No deal is open. If they want to buy, open one with orbit.records.create, kind opportunity')
        + `, naming title, stage_id${companyId?', company_id':''}${contactId?', contact_ids and primary_contact_id':''}.`+left.next};
  }

  /** What a lead about records Orbit already has gave beyond them. */
  private async leftOver(lead:LeadInput, companyId:string|null, person:KnownContact|null, deals:Pick<LeadOutcome,'opportunityId'|'openDeals'>) {
    return leftOver(lead,{person,company:companyId ? await this.companies.byId(companyId) : null,
      dealTitle:deals.openDeals?.find(deal=>deal.id===deals.opportunityId)?.title ?? null});
  }

  /** The open deals of this person, or of the company when no person is given. */
  private async deals(contactId:string|null, companyId:string|null):Promise<{opportunityId:string|null;openDeals?:OpenDeal[];lastClosedDeal?:LeadOutcome['lastClosedDeal']}> {
    const rows = (await this.bindings.DB.prepare(`SELECT o.id,o.title,o.lifecycle,o.closed_at AS closedAt,s.name AS stage FROM opportunities o
      LEFT JOIN pipeline_stages s ON s.id=o.stage_id
      WHERE ${contactId ? 'o.id IN(SELECT opportunity_id FROM opportunity_contacts WHERE contact_id=?)' : 'o.company_id=?'}
      ORDER BY o.lifecycle='open' DESC,COALESCE(o.closed_at,o.created_at) DESC,o.id DESC LIMIT 20`).bind(contactId??companyId)
      .all<OpenDeal&{lifecycle:'open'|'won'|'lost';closedAt:string|null}>()).results;
    const open = rows.filter(row=>row.lifecycle==='open'), closed = rows[0];
    if (open.length) return {opportunityId:open[0]!.id,openDeals:open.map(({id,title,stage})=>({id,title,stage}))};
    return {opportunityId:null,...(closed ? {lastClosedDeal:{id:closed.id,title:closed.title,lifecycle:closed.lifecycle as 'won'|'lost',closedAt:closed.closedAt}} : {})};
  }

  private async samePhone(phone:string, contactId:string) {
    const wanted = digits(phone);
    if (wanted.length<7) return [];
    const rows = (await this.bindings.DB.prepare("SELECT id,phone FROM contacts WHERE phone LIKE ? AND id<>? LIMIT 200")
      .bind(`%${wanted.slice(-2).split('').join('%')}%`,contactId).all<{id:string;phone:string}>()).results;
    return rows.filter(row=>digits(row.phone)===wanted).map(row=>row.id).slice(0,10);
  }

  /** The lead's provenance: an immutable signal on the native lead-supply source. */
  private async signal(eventId:string, type:string, lead:LeadInput, ids:{companyId:string|null;contactId:string|null;opportunityId:string|null}, deals:(string|null)[]) {
    const at = new Date(this.ctx.now()).toISOString(), id = createId(Date.parse(at));
    const source = this.source;
    // No personal detail is kept here: the person's own fields live on the contact, which erasure removes.
    const payload = JSON.stringify({source:{name:source.name,kind:source.kind??null,url:source.url??null,asOf:source.asOf},
      // Bind the original target in the same immutable signal as its links.
      // Delivery identity never replaces the source/person deduplication key.
      ...(lead.deliveryKey ? {delivery:{key:lead.deliveryKey,...ids}} : {}),
      // Supply counts a lead without a company only when it never had one.
      ...(ids.companyId ? {} : {withoutCompany:true}),
      fit:{value:lead.fit.value,reason:lead.fit.reason??null},eligibility:lead.eligibility?{value:lead.eligibility.value,basis:lead.eligibility.basis}:null});
    const again = type===interestSignalType, basis = again ? 'New interest from lead source' : 'Added from lead source';
    const record = ids.companyId ? {type:'company' as const,id:ids.companyId} : {type:'contact' as const,id:ids.contactId!};
    const event = {eventId,type,subject:`${again?'New interest':'Lead'} from ${source.name}`,occurredAt:source.asOf,record};
    const targets:SignalTarget[] = [
      ...(ids.companyId?[{type:'company' as const,id:ids.companyId,basis}]:[]),
      ...(ids.contactId?[{type:'contact' as const,id:ids.contactId,basis}]:[]),
      ...deals.filter(deal=>deal!==null).map(deal=>({type:'opportunity' as const,id:deal,basis})),
    ];
    await this.db.batch([
      this.db.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Lead supply','lead_supply',1,?,?)").bind(leadSupplySourceId,at,at),
      this.db.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id,leadSupplySourceId,eventId,type,event.subject,source.asOf,at,await payloadHash(payload),'observed',basis,at,payload),
      // updated_at versions the source for every cited claim. Intake only changes its activity.
      this.db.prepare('UPDATE signal_sources SET last_accepted_at=? WHERE id=?').bind(at,leadSupplySourceId),
      ...await new IngestionRepository(this.db).linkStatements(id,event,targets,this.operatorId,at,'operator','Lead supply',again?{text:lead.fit.reason??''}:undefined),
    ]);
    return id;
  }
}
