import type { z } from 'zod';
import { createId } from '../../../shared/ids';
import { isFullOperator } from '../../access/identity-class';
import { contactPrimaryCompanyActivity } from '../../relationships';
import { executeArchiveErasure } from '../archive-erasure';
import { companyDomainKey, contactEmailKey } from '../identity';
import { RecordsRepository } from '../repository';
import { audit, RecordError } from '../shared';
import { contactStopStatements, invalidateSuppressedWork } from '../suppression-effects';
import { suppressionContextFence, suppressionHashes, suppressionPredicate } from '../suppression';
import { typedFields } from '../typed-fields';
import { leadErasureStatements } from './erasure';
import type { leadActivity, leadConversion, leadStatus, newLead } from './schema';

type Lead = {
  id: string;
  name: string;
  email_key: string;
  company_name: string;
  company_domain: string | null;
  source: string;
  consent: 'not_recorded' | 'contactable' | 'do_not_contact';
  status: z.infer<typeof leadStatus>;
  created_at: string;
  qualified_at: string | null;
  converted_at: string | null;
  contact_id: string | null;
  company_id: string | null;
  opportunity_id: string | null;
};
type LeadEntry = { id: string; kind: string; occurred_at: string; actor_name: string | null; payload_json: string };
type Contactability = 'contactable' | 'do_not_contact';
type NamedRecord = { id: string; name: string };
type ContactMatch = { id: string; name: string | null; company_id: string | null };

export class LeadRepository {
  constructor(private readonly db: D1Database) {}

  async list(status: Lead['status'] | null, before: string | null) {
    const { results } = await this.db.prepare(`SELECT * FROM record_leads
      WHERE (? IS NULL OR status=?) AND (? IS NULL OR id<?) ORDER BY id DESC LIMIT 51`)
      .bind(status, status, before, before).all<Lead>();
    return { leads: results.slice(0, 50), nextBefore: results.length > 50 ? results[49].id : null };
  }

  private async lead(id: string) {
    const lead = await this.db.prepare('SELECT * FROM record_leads WHERE id=?').bind(id).first<Lead>();
    if (!lead) throw new RecordError(404, 'Lead not found.');
    return lead;
  }

  async detail(id: string) {
    const lead = await this.lead(id);
    const { results: history } = await this.db.prepare(`SELECT t.id,t.kind,t.occurred_at,o.display_name AS actor_name,t.payload_json
      FROM record_lead_entries l JOIN timeline_entries t ON t.id=l.entry_id
      LEFT JOIN operators o ON o.id=t.actor_id WHERE l.lead_id=? ORDER BY t.occurred_at DESC,t.id DESC`)
      .bind(id).all<LeadEntry>();
    const contactability = lead.contact_id
      ? await this.db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(lead.contact_id).first<Contactability>('contactability')
      : null;
    return { lead, history, contactability };
  }

  private guard(condition: string, ...bindings: unknown[]) {
    return this.db.prepare(`INSERT INTO runtime_controls(name,value)
      SELECT 'lead_mutation_guard',NULL WHERE NOT (${condition})`).bind(...bindings);
  }

  private async write(actor: string, statements: D1PreparedStatement[], eraseArchiveCopies = false) {
    const authority = this.guard(`EXISTS(SELECT 1 FROM operators o WHERE o.id=? AND o.status='active'
      AND NOT EXISTS(SELECT 1 FROM access_collaborators c WHERE c.operator_id=o.id))`, actor);
    try {
      const guarded = [authority, ...statements];
      if (eraseArchiveCopies) await executeArchiveErasure(this.db, guarded);
      else await this.db.batch(guarded);
    } catch (error) {
      if (String(error).includes('record_leads.email_key')) {
        throw new RecordError(409, 'A lead with this email is already in the inbox.');
      }
      if (/runtime_controls\.value|identity_guards|UNIQUE constraint|RECORD_IDENTITY_CONFLICT|FOREIGN KEY/.test(String(error))) {
        if (!await isFullOperator(this.db, actor)) throw new RecordError(403, 'Lead changes require a full operator.');
        throw new RecordError(409, 'The lead or related records changed. Reload and try again.');
      }
      throw error;
    }
  }

  private entry(id: string, entryId: string, kind: string, actor: string, at: string, payload: object) {
    return [
      this.db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
        VALUES(?,?,?,?,'operator',?,'lead',?)`).bind(entryId, kind, at, at, actor, JSON.stringify(payload)),
      this.db.prepare('INSERT INTO record_lead_entries VALUES(?,?)').bind(id, entryId),
    ];
  }

  async create(input: z.infer<typeof newLead>, actor: string) {
    const id = createId(), at = new Date().toISOString();
    await this.write(actor, [
      this.db.prepare(`INSERT INTO record_leads(id,name,email_key,company_name,company_domain,source,consent,status,created_at)
        VALUES(?,?,?,?,?,?,?,'new',?)`).bind(id, input.name, contactEmailKey(input.email), input.companyName,
        input.companyDomain || null, input.source, input.consent, at),
      ...this.entry(id, createId(), 'lead.created', actor, at, { text: 'Added lead', source: input.source, consent: input.consent }),
    ]);
    return { id };
  }

  async log(id: string, input: z.infer<typeof leadActivity>, actor: string) {
    if ((await this.lead(id)).status === 'converted') throw new RecordError(409, 'Log new activity on the converted records.');
    const entryId = createId();
    await this.write(actor, [
      this.guard("EXISTS(SELECT 1 FROM record_leads WHERE id=? AND status<>'converted')", id),
      ...this.entry(id, entryId, `lead.${input.kind}`, actor, new Date().toISOString(), { text: input.text }),
    ]);
    return { id: entryId };
  }

  async qualify(id: string, actor: string) {
    const lead = await this.lead(id);
    if (lead.status !== 'new') return { id, status: lead.status };
    const at = new Date().toISOString();
    try {
      await this.write(actor, [
        this.guard("EXISTS(SELECT 1 FROM record_leads WHERE id=? AND status='new')", id),
        this.db.prepare("UPDATE record_leads SET status='qualified',qualified_at=? WHERE id=?").bind(at, id),
        ...this.entry(id, createId(), 'lead.qualified', actor, at, { text: 'Qualified lead' }),
      ]);
    } catch (error) {
      if (!(error instanceof RecordError && error.status === 409 && (await this.lead(id)).status !== 'new')) throw error;
    }
    return { id, status: (await this.lead(id)).status };
  }

  async erase(id: string, actor: string) {
    if ((await this.lead(id)).status === 'converted') throw new RecordError(409, 'Erase the linked contact to remove converted lead data.');
    await this.write(actor, [
      this.guard("EXISTS(SELECT 1 FROM record_leads WHERE id=? AND status<>'converted')", id),
      ...leadErasureStatements(this.db, { leadId: id }),
      audit(this.db, actor, 'lead.erased', 'lead', 'erased'),
    ], true);
    return { deleted: true };
  }

  private contact(key: string) {
    return this.db.prepare(`SELECT id,name,company_id FROM contacts WHERE email_key=? OR id=(
      SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?)`)
      .bind(key, key).first<ContactMatch>();
  }

  private company(key: string | null) {
    if (!key) return null;
    return this.db.prepare(`SELECT id,name FROM companies WHERE primary_domain_key=? OR id=(
      SELECT survivor_id FROM record_aliases WHERE record_type='company' AND identity_key=?)`)
      .bind(key, key).first<NamedRecord>();
  }

  async convert(id: string, input: z.infer<typeof leadConversion>, actor: string) {
    const lead = await this.lead(id);
    if (lead.status === 'converted') return this.detail(id);
    if (lead.status !== 'qualified') throw new RecordError(409, 'Qualify the lead before converting it.');
    try {
      await this.commitConversion(lead, input, actor);
    } catch (error) {
      // A concurrent conversion can win at any point during preparation. Its receipt is the result.
      if (!(error instanceof RecordError && ([400, 404, 409].includes(error.status)) && (await this.lead(id)).status === 'converted')) throw error;
    }
    return this.detail(id);
  }

  private async matchTargets(lead: Lead) {
    const contact = await this.contact(lead.email_key);
    const settings = await this.db.prepare("SELECT free_mail_domains_json FROM workspace_settings WHERE id='workspace'")
      .first<string>('free_mail_domains_json');
    const domainKey = companyDomainKey(lead.company_domain, JSON.parse(settings ?? '[]'));
    const company = domainKey ? await this.company(domainKey) : contact?.company_id
      ? await this.db.prepare('SELECT id,name FROM companies WHERE id=?').bind(contact.company_id).first<NamedRecord>()
      : null;
    return { contact, company, domainKey, settings };
  }

  async conversionOptions(lead: Lead) {
    const { contact, company } = await this.matchTargets(lead);
    const [stages, operators, contactFields, companyFields, dealFields] = await Promise.all([
      this.db.prepare(`SELECT s.id,s.name,p.name AS pipeline FROM pipeline_stages s
        JOIN pipeline_stage_rules r ON r.stage_id=s.id JOIN pipelines p ON p.id=r.pipeline_id
        ORDER BY p.is_default DESC,p.name,s.position`).all<{ id: string; name: string; pipeline: string }>(),
      this.db.prepare(`SELECT id,display_name FROM operators o WHERE status='active'
        AND NOT EXISTS(SELECT 1 FROM access_collaborators c WHERE c.operator_id=o.id)
        ORDER BY display_name,id`).all<{ id: string; display_name: string }>(),
      contact ? [] : typedFields(this.db, 'contact'),
      company ? [] : typedFields(this.db, 'company'),
      typedFields(this.db, 'opportunity'),
    ]);
    return { contact, company, stages: stages.results, operators: operators.results, contactFields, companyFields, dealFields };
  }

  private async commitConversion(lead: Lead, input: z.infer<typeof leadConversion>, actor: string) {
    const { id } = lead;
    const db = this.db, records = new RecordsRepository(db), at = new Date().toISOString();
    const { contact, company, domainKey, settings } = await this.matchTargets(lead);
    if ((input.expectedContactId !== undefined && input.expectedContactId !== (contact?.id ?? null))
      || (input.expectedCompanyId !== undefined && input.expectedCompanyId !== (company?.id ?? null))) {
      throw new RecordError(409, 'The matching contact or company changed. Review the conversion again.');
    }
    const contactId = contact?.id ?? createId(), companyId = company?.id ?? createId(), dealId = createId();
    const pendingRecords = { companyId: company ? undefined : companyId, contactId: contact ? undefined : contactId };
    const statements = [
      this.guard("EXISTS(SELECT 1 FROM record_leads WHERE id=? AND status='qualified')", id),
      this.guard(`(SELECT id FROM contacts WHERE email_key=? OR id=(SELECT survivor_id FROM record_aliases
        WHERE record_type='contact' AND identity_key=?)) IS ?`, lead.email_key, lead.email_key, contact?.id ?? null),
    ];
    if (contact) statements.push(this.guard('EXISTS(SELECT 1 FROM contacts WHERE id=? AND company_id IS ?)', contactId, contact.company_id));
    if (lead.company_domain) statements.push(this.guard(
      "(SELECT free_mail_domains_json FROM workspace_settings WHERE id='workspace') IS ?", settings));
    if (domainKey) statements.push(this.guard(`(SELECT id FROM companies WHERE primary_domain_key=?
      OR id=(SELECT survivor_id FROM record_aliases WHERE record_type='company' AND identity_key=?)) IS ?`, domainKey, domainKey, company?.id ?? null));

    if (input.ownerId) statements.push(this.guard(`EXISTS(SELECT 1 FROM operators o WHERE o.id=? AND o.status='active'
      AND NOT EXISTS(SELECT 1 FROM access_collaborators c WHERE c.operator_id=o.id))`, input.ownerId));
    if (!company) statements.push(...(await records.prepareSave('company', {
      name: lead.company_name, primary_domain: lead.company_domain, custom_fields: input.companyFields,
    }, actor, undefined, { createId: companyId })).statements);
    if (!contact) {
      statements.push(...(await records.prepareSave('contact', {
        name: lead.name, email: lead.email_key, company_id: companyId, custom_fields: input.contactFields,
        contactability: lead.consent === 'contactable' ? 'contactable' : 'do_not_contact',
      }, actor, undefined, { createId: contactId, pendingRecords })).statements);
    } else {
      if (!contact.company_id) statements.push(
        db.prepare('UPDATE contacts SET company_id=?,updated_at=? WHERE id=?').bind(companyId, at, contactId),
        ...contactPrimaryCompanyActivity(db, actor, contactId, null, companyId, at),
      );
      if (lead.consent === 'do_not_contact') {
        statements.push(...await contactStopStatements(db, contactId, [lead.email_key]));
      } else {
        const tokens = await suppressionHashes(db, lead.email_key);
        statements.push(
          ...suppressionContextFence(db, tokens),
          db.prepare(`UPDATE contacts SET contactability='do_not_contact',updated_at=?
            WHERE id=? AND contactability<>'do_not_contact' AND ${suppressionPredicate(tokens)}`).bind(at, contactId),
          ...invalidateSuppressedWork(db, contactId),
        );
      }
    }

    statements.push(...(await records.prepareSave('opportunity', {
      title: input.title, stage_id: input.stageId, owner_id: input.ownerId, value_cents: input.valueCents,
      expected_close_at: input.expectedCloseAt, company_id: companyId, contact_ids: [contactId],
      primary_contact_id: contactId, custom_fields: input.dealFields,
    }, actor, undefined, { createId: dealId, pendingRecords })).statements);
    const entryId = createId();
    statements.push(
      db.prepare(`UPDATE record_leads SET status='converted',converted_at=?,contact_id=?,company_id=?,opportunity_id=?
        WHERE id=?`).bind(at, contactId, companyId, dealId, id),
      db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
        SELECT ?,'lead.converted',?,?,'operator',?,'lead',json_object(
          'text','Converted lead','source',?,'consent',?,'contactability',contactability) FROM contacts WHERE id=?`)
        .bind(entryId, at, at, actor, lead.source, lead.consent, contactId),
      db.prepare('INSERT INTO record_lead_entries VALUES(?,?)').bind(id, entryId),
      ...([['contact', contactId], ['company', companyId], ['opportunity', dealId]] as const).map(([kind, recordId]) =>
        db.prepare('INSERT INTO timeline_entry_records SELECT entry_id,?,? FROM record_lead_entries WHERE lead_id=?')
          .bind(kind, recordId, id)),
    );
    await this.write(actor, statements);
  }
}
