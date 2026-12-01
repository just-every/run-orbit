import type { Row } from '../source';
import type { ImportPlan } from '../../../../modules/import-kit/d1/index';

const assumedCurrencyPrefix = 'SALESFORCE_ASSUMED_CURRENCY_';

export function salesforceAssumedCurrency(currency: string) {
  return {
    severity: 'warning' as const,
    code: `${assumedCurrencyPrefix}${currency}`,
    message: `Opportunities with an amount and no currency code use the reviewed workspace currency (${currency}).`,
  };
}

export function salesforceReviewCurrency(plan: ImportPlan) {
  if (!plan.namespace.startsWith('orbit:salesforce:')) return undefined;
  let hasAmountWithoutCurrency = false;
  for (const entry of plan.entries) {
    if (entry.source.kind !== 'deal' || entry.rejection) continue;
    const payload = entry.source.payload as { data?: { currency?: string; amount?: string } };
    const currency = payload.data?.currency?.toUpperCase();
    if (currency) return currency;
    if (payload.data?.amount) hasAmountWithoutCurrency = true;
  }
  if (!hasAmountWithoutCurrency) return undefined;
  const assumed = plan.source.diagnostics.find(item => item.code.startsWith(assumedCurrencyPrefix));
  return assumed?.code.slice(assumedCurrencyPrefix.length) ?? null;
}

export function salesforceDomain(website: string) {
  try {
    const url = new URL(website.includes('://') ? website : `https://${website}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    return url.hostname;
  } catch {
    throw new Error('Map a valid Salesforce website or leave that field out.');
  }
}

function exportBoolean(value: string | undefined) {
  if (!value) return undefined;
  if (/^(true|1)$/i.test(value)) return true;
  if (/^(false|0)$/i.test(value)) return false;
  throw new Error('Salesforce checkbox values must be true, false, 1 or 0.');
}

export function salesforceLifecycle(data: Row['data']) {
  const closed = exportBoolean(data.is_closed);
  const won = exportBoolean(data.is_won);
  if ((closed === false && won === true) || (closed === true && won === undefined)) {
    throw new Error('Map the Salesforce IsClosed and IsWon columns to import this opportunity’s status.');
  }
  return won ? 'won' : closed ? 'lost' : 'open';
}

export function salesforceContactRoles(rows: Row[], duplicates: Set<string>) {
  const byOpportunity = new Map<string, Row[]>();
  for (const row of rows) {
    if (row.kind !== 'contact_role' || row.error || duplicates.has(`contact_role:${row.id}`)) continue;
    if (!row.data.opportunity_id || !row.data.contact_id) {
      row.error = 'A contact role needs both an OpportunityId and a ContactId.';
      continue;
    }
    const roles = byOpportunity.get(row.data.opportunity_id) ?? [];
    roles.push(row);
    byOpportunity.set(row.data.opportunity_id, roles);
  }
  return byOpportunity;
}

export function salesforceOpportunityContacts(roles: Row[], directContacts: string[], resolve: (row: Row) => string[]) {
  const contacts = new Set(directContacts);
  const primary = new Set<string>();
  const explicitlyNotPrimary = new Set<string>();
  const associations = [];
  for (const row of roles) {
    try {
      const [contact, extra] = resolve(row);
      if (!contact || extra) throw new Error('A contact role must link to one contact.');
      const isPrimary = exportBoolean(row.data.is_primary);
      if (isPrimary) primary.add(contact);
      if (isPrimary === false) explicitlyNotPrimary.add(contact);
      contacts.add(contact);
      associations.push({ sourceId: row.id, contactId: row.data.contact_id, isPrimary: isPrimary ?? false });
    } catch (error) {
      row.error = (error as Error).message;
    }
  }
  if (primary.size > 1) throw new Error('Salesforce has more than one primary contact for this opportunity. Correct its contact roles.');
  if ([...primary].some(contact => explicitlyNotPrimary.has(contact))) {
    throw new Error('Salesforce marks the same contact as both primary and non-primary. Correct its contact roles.');
  }
  return {
    contacts: [...contacts],
    primary: [...primary][0] ?? directContacts.find(contact => !explicitlyNotPrimary.has(contact)),
    associations: associations.sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
  };
}
