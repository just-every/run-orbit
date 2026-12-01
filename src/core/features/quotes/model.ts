export const maxQuoteLines = 20;
export const maxQuantity = 10_000;
export const maxUnitCents = 1_000_000_000;

export const taxChoices = {
  collect: 'Charge US sales tax',
  exempt: 'US sales tax exempt',
  not_collected: 'US sales tax not collected',
} as const;

export type TaxTreatment =
  | { kind: 'collect'; rateBps: number }
  | { kind: 'exempt' | 'not_collected'; reason: string };

export type Product = { id: string; name: string; unitCents: number };
export type Recipient = { id: string; name: string | null; email: string };
export type QuoteLineInput = { productId: string; quantity: number; unitCents: number; discountBps: number };
export type QuoteLine = QuoteLineInput & {
  product: string; grossCents: number; discountCents: number; netCents: number;
};

export type QuoteSnapshot = {
  company: string; opportunity: string; recipient: Recipient;
  expiresOn: string; timezone: string; tax: TaxTreatment; lines: QuoteLine[];
  subtotalCents: number; discountCents: number; taxableCents: number; taxCents: number; totalCents: number;
};

export type QuoteRevision = { id: string; version: number; approvedAt: string | null };
export type QuoteVersion = QuoteRevision & { snapshot: QuoteSnapshot };
export type QuoteWorkspace = {
  companyId: string | null; products: Product[]; recipients: Recipient[];
  currentVersion: number; current: QuoteVersion | null; history: QuoteRevision[];
  today: string;
};

export function decimalHundredths(value: string) {
  if (!/^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return NaN;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

const roundShare = (cents: number, bps: number) => Number((BigInt(cents) * BigInt(bps) + 5_000n) / 10_000n);

export function quoteTotals(lines: (QuoteLineInput & { product: string })[], tax: TaxTreatment) {
  const priced = lines.map(line => {
    const grossCents = line.unitCents * line.quantity;
    const discountCents = roundShare(grossCents, line.discountBps);
    return { ...line, grossCents, discountCents, netCents: grossCents - discountCents };
  });
  const subtotalCents = priced.reduce((sum, line) => sum + line.grossCents, 0);
  const discountCents = priced.reduce((sum, line) => sum + line.discountCents, 0);
  const netCents = subtotalCents - discountCents;
  const taxableCents = tax.kind === 'collect' ? netCents : 0;
  const taxCents = tax.kind === 'collect' ? roundShare(taxableCents, tax.rateBps) : 0;
  return { lines: priced, subtotalCents, discountCents, taxableCents, taxCents, totalCents: netCents + taxCents };
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const quoteMoney = (cents: number) => usd.format(cents / 100);
export const quotePercent = (bps: number) => `${bps / 100}%`;
export const taxDisclosure = (tax: TaxTreatment) => tax.kind === 'collect'
  ? `US sales tax ${quotePercent(tax.rateBps)} on the discounted subtotal`
  : `${taxChoices[tax.kind]}: ${tax.reason}`;

export function quoteDay(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
