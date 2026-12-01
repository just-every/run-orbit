import { AccessError, check, deny } from '../access/errors';
import { fullOperatorFence, isFullOperator } from '../access/identity-class';
import { AccessService } from '../access/service';
import { domainEventStatements } from '../effects/event-statements';
import type { AuthenticatedOperator } from '../identity';
import { OperationsStore } from '../operations/store';
import { RecordError } from '../records/shared';
import type { Clock } from '../../platform/clock';
import type { ActorContext } from '../../shared/expansion-contracts';
import { createId } from '../../shared/ids';
import type { ProductInput, VersionInput } from './input';
import { quoteDay, quoteTotals, type Product, type QuoteSnapshot, type QuoteVersion, type QuoteWorkspace, type Recipient } from './model';

type QuoteActor = ActorContext & { principal: { kind: 'operator'; operatorId: string; sessionId: string } };
type Deal = { companyId: string | null; company: string | null; opportunity: string; timezone: string; currentVersion: number };
type VersionRow = { id: string; version: number; approvedAt: string | null; snapshotJson: string };
type QuoteDeal = Deal & { companyId: string; company: string };

// A deal contact represents this account through its primary or a verified secondary company.
const recipientQuery = `
  SELECT c.id,c.name,c.email FROM contacts c
  JOIN opportunity_contacts link ON link.contact_id=c.id
  JOIN opportunities deal ON deal.id=link.opportunity_id
  WHERE deal.id=? AND c.email IS NOT NULL AND c.contactability='contactable'
    AND (c.company_id=deal.company_id OR EXISTS(
      SELECT 1 FROM contact_company_relationships r
      WHERE r.contact_id=c.id AND r.company_id=deal.company_id AND r.verified=1
    ))`;
const dealQuery = `
  SELECT o.company_id AS companyId,c.name AS company,o.title AS opportunity,
    w.timezone,COALESCE(q.current_version,0) AS currentVersion
  FROM opportunities o JOIN workspace_settings w ON w.id='workspace'
  LEFT JOIN companies c ON c.id=o.company_id
  LEFT JOIN deal_quotes q ON q.opportunity_id=o.id AND q.company_id=o.company_id
  WHERE o.id=?`;
const versionColumns = 'v.id,v.version,v.approved_at AS approvedAt,v.snapshot_json AS snapshotJson';
const exactRecipient = recipientQuery + ' AND deal.company_id=? AND c.id=? AND c.name IS ? AND c.email=?';
const currentJoin = `FROM quote_versions v
  JOIN deal_quotes q USING(opportunity_id,company_id)
  JOIN opportunities o ON o.id=v.opportunity_id AND o.company_id=v.company_id
  WHERE v.opportunity_id=? AND v.id=? AND v.version=q.current_version`;

function version(row: VersionRow): QuoteVersion {
  return { id: row.id, version: row.version, approvedAt: row.approvedAt, snapshot: JSON.parse(row.snapshotJson) as QuoteSnapshot };
}

export class QuoteRepository {
  private readonly access: AccessService;
  private readonly store: OperationsStore;

  constructor(db: D1Database, private readonly clock: Clock) {
    this.access = new AccessService(db);
    this.store = new OperationsStore(db, this.access, domainEventStatements);
  }

  async actor(operator: AuthenticatedOperator): Promise<QuoteActor> {
    const actor = await this.access.authorizeLegacy(operator, crypto.randomUUID());
    if (actor.principal.kind !== 'operator' || !await isFullOperator(this.store.db, actor.principal.operatorId)) {
      deny('Quotes require a full operator.');
    }
    this.access.addDependencyFences(actor, fullOperatorFence(actor), 'quotes-class');
    return actor as QuoteActor;
  }

  private async read<T>(actor: QuoteActor, sql: string, bindings: string[]) {
    return (await this.store.mutations.read<T>(actor, sql, bindings)).results;
  }

  async workspace(actor: QuoteActor, id: string): Promise<QuoteWorkspace> {
    // Correlated reads use one snapshot: a company reassignment cannot mix data from two accounts.
    const [row] = await this.read<Deal & { products: string; recipients: string; history: string; current: string | null }>(actor, `
      WITH scope AS (${dealQuery}), recipients AS (${recipientQuery})
      SELECT scope.*,
        (SELECT json_group_array(json_object('id',id,'name',name,'unitCents',unit_cents))
         FROM (SELECT * FROM quote_products WHERE company_id=scope.companyId ORDER BY name,id)) AS products,
        (SELECT json_group_array(json_object('id',id,'name',name,'email',email))
         FROM (SELECT * FROM recipients ORDER BY name,email,id)) AS recipients,
        (SELECT json_group_array(json_object('id',id,'version',version,'approvedAt',approved_at))
         FROM (SELECT * FROM quote_versions WHERE opportunity_id=? AND company_id=scope.companyId ORDER BY version DESC)) AS history,
        (SELECT json_object('id',id,'version',version,'approvedAt',approved_at,'snapshotJson',snapshot_json)
         FROM quote_versions WHERE opportunity_id=? AND company_id=scope.companyId AND version=scope.currentVersion) AS current
      FROM scope
    `, [id, id, id, id]);
    if (!row) throw new RecordError(404, 'Opportunity not found.');
    return {
      companyId: row.companyId, today: quoteDay(this.clock.now(), row.timezone),
      products: JSON.parse(row.products), recipients: JSON.parse(row.recipients),
      currentVersion: row.currentVersion, history: JSON.parse(row.history),
      current: row.current ? version(JSON.parse(row.current)) : null,
    };
  }

  private async deal(actor: QuoteActor, id: string, companyId: string): Promise<QuoteDeal> {
    const [ deal ] = await this.read<Deal>(actor, dealQuery, [id]);
    if (!deal) throw new RecordError(404, 'Opportunity not found.');
    if (deal.companyId !== companyId || deal.company === null) {
      throw new AccessError('conflict', 'The opportunity company changed. Reload before continuing.');
    }
    return { ...deal, companyId, company: deal.company };
  }

  private companyGuard(id: string, companyId: string) {
    return this.store.guard('EXISTS(SELECT 1 FROM opportunities WHERE id=? AND company_id=?)', [id, companyId]);
  }

  private recipientBindings(id: string, companyId: string, recipient: Recipient) {
    return [id, companyId, recipient.id, recipient.name, recipient.email];
  }

  async addProduct(actor: QuoteActor, id: string, input: ProductInput) {
    await this.deal(actor, id, input.companyId);
    const product = { id: createId(), name: input.name, unitCents: input.unitCents };
    const result = await this.store.mutations.commit(actor, [
      ...this.companyGuard(id, input.companyId),
      { sql: 'INSERT INTO quote_products(id,company_id,name,unit_cents) VALUES(?,?,?,?) ON CONFLICT(company_id,name) DO NOTHING',
        bindings: [product.id, input.companyId, product.name, product.unitCents] },
    ]);
    if (!result.at(-1)?.meta.changes) throw new AccessError('conflict', 'A product with that name already exists in this price book.');
    return product;
  }

  async save(actor: QuoteActor, id: string, input: VersionInput) {
    const { companyId, previousVersion, recipientId, expiresOn, tax } = input;
    const deal = await this.deal(actor, id, companyId);
    if (deal.currentVersion !== previousVersion) {
      throw new AccessError('conflict', 'A newer quote version is saved. Reload before editing.');
    }
    const now = this.clock.now();
    check(expiresOn >= quoteDay(now, deal.timezone), 'Use an expiry date of today or later.');
    const [recipient] = await this.read<Recipient>(actor, recipientQuery + ' AND deal.company_id=? AND c.id=?', [id, companyId, recipientId]);
    check(recipient, 'Choose a contactable recipient linked to this opportunity and company.');
    const products = await this.read<Product>(actor,
      'SELECT id,name,unit_cents AS unitCents FROM quote_products WHERE company_id=? AND id IN (SELECT value FROM json_each(?))',
      [companyId, JSON.stringify(input.lines.map(line => line.productId))]);
    const byId = new Map(products.map(product => [product.id, product]));
    const lines = input.lines.map(line => {
      const product = byId.get(line.productId);
      check(product, 'Choose products from this company’s price book.');
      return { ...line, product: product.name };
    });
    const snapshot: QuoteSnapshot = {
      company: deal.company, opportunity: deal.opportunity, recipient, expiresOn, timezone: deal.timezone, tax,
      ...quoteTotals(lines, tax),
    };
    const next = previousVersion + 1;
    const versionId = createId();
    await this.store.mutations.commit(actor, [
      ...this.companyGuard(id, companyId),
      ...this.store.guard(`EXISTS(${exactRecipient})`, this.recipientBindings(id, companyId, recipient)),
      ...this.store.guard('COALESCE((SELECT current_version FROM deal_quotes WHERE opportunity_id=? AND company_id=?),0)=?',
        [id, companyId, previousVersion]),
      { sql: `INSERT INTO deal_quotes VALUES(?,?,?)
          ON CONFLICT(opportunity_id,company_id) DO UPDATE SET current_version=excluded.current_version`,
        bindings: [id, companyId, next] },
      { sql: `INSERT INTO quote_versions(id,opportunity_id,company_id,version,recipient_id,snapshot_json,created_at,created_by)
          VALUES(?,?,?,?,?,?,?,?)`,
        bindings: [versionId, id, companyId, next, recipientId, JSON.stringify(snapshot), now.toISOString(), actor.principal.operatorId] },
    ]);
    return { id: versionId, version: next, approvedAt: null, snapshot };
  }

  async approve(actor: QuoteActor, id: string, versionId: string, recipientId: string) {
    const [row] = await this.read<VersionRow & { companyId: string }>(actor,
      `SELECT ${versionColumns},v.company_id AS companyId ${currentJoin}`, [id, versionId]);
    if (!row) throw new AccessError('conflict', 'Only the current quote version can be approved. Reload and review it.');
    const quote = version(row);
    const { recipient, expiresOn, timezone } = quote.snapshot;
    if (recipient.id !== recipientId) throw new AccessError('conflict', 'The recipient differs from the saved version.');
    if (quote.approvedAt) return quote;
    if (expiresOn < quoteDay(this.clock.now(), timezone)) throw new AccessError('conflict', 'This version has expired. Save and review a new version.');
    const bindings = this.recipientBindings(id, row.companyId, recipient);
    const [eligible] = (await this.store.mutations.read<Recipient>(actor,
      exactRecipient, bindings)).results;
    if (!eligible) throw new AccessError('conflict', 'The saved recipient changed or is unavailable. Save and review a new version.');
    const { renderQuotePdf } = await import('./pdf');
    const pdf = await renderQuotePdf(quote);
    const now = this.clock.now();
    if (expiresOn < quoteDay(now, timezone)) throw new AccessError('conflict', 'This version has expired. Save and review a new version.');
    const approvedAt = now.toISOString();
    await this.store.mutations.commit(actor, [
      ...this.store.guard(`EXISTS(${exactRecipient})`, bindings),
      ...this.store.guard(`EXISTS(SELECT 1 ${currentJoin} AND v.approved_at IS NULL)`, [id, versionId]),
      { sql: 'UPDATE quote_versions SET approved_at=?,approved_by=?,pdf_base64=? WHERE id=?',
        bindings: [approvedAt, actor.principal.operatorId, pdf, versionId] },
      ...this.store.mutations.event(actor, 'quote.version.approved', { ...actor, type: 'quote', id: versionId }, quote.version, {}),
    ]);
    return { ...quote, approvedAt };
  }

  async pdf(actor: QuoteActor, id: string, versionId: string) {
    const [row] = await this.read<{ pdf: string | null; version: number }>(actor, `
      SELECT v.pdf_base64 AS pdf,v.version FROM quote_versions v
      JOIN opportunities o ON o.id=v.opportunity_id AND o.company_id=v.company_id
      WHERE v.opportunity_id=? AND v.id=?`, [id, versionId]);
    if (!row) throw new RecordError(404, 'Quote version not found.');
    if (!row.pdf) throw new AccessError('conflict', 'Approve this exact quote version before exporting its PDF.');
    return { bytes: Uint8Array.from(atob(row.pdf), byte => byte.charCodeAt(0)), version: row.version };
  }
}
