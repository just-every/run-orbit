import { z } from 'zod';
import { decimalHundredths, maxQuantity, maxQuoteLines, maxUnitCents } from './model';

export const recordId = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u);
const decimal = (max: number, min = 0) => z.string().transform(decimalHundredths).pipe(z.number().int().min(min).max(max));
const natural = (min: number, max: number) => z.string().regex(/^\d{1,16}$/).transform(Number).pipe(z.number().int().min(min).max(max));
const date = z.iso.date();
const tax = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('collect'), rateBps: decimal(10_000, 1) }),
  z.object({ kind: z.literal('exempt'), reason: text(200) }),
  z.object({ kind: z.literal('not_collected'), reason: text(200) }),
]);
export const productInput = z.object({ companyId: recordId, name: text(100), unitCents: decimal(maxUnitCents) }).strict();
export const versionInput = z.object({
  companyId: recordId,
  previousVersion: natural(0, Number.MAX_SAFE_INTEGER - 1),
  recipientId: recordId,
  expiresOn: date,
  tax,
  lines: z.array(z.object({
    productId: recordId,
    quantity: natural(1, maxQuantity),
    unitCents: decimal(maxUnitCents),
    discountBps: decimal(10_000),
  }).strict()).min(1).max(maxQuoteLines),
}).strict();
export const approvalInput = z.object({ recipientId: recordId }).strict();
export type ProductInput = z.infer<typeof productInput>;
export type VersionInput = z.infer<typeof versionInput>;
