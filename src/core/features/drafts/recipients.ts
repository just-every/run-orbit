import { z } from 'zod';

export const recipientFields = ['to', 'cc', 'bcc'] as const;
export type RecipientField = typeof recipientFields[number];
export const recipientLabels = { to: 'To', cc: 'CC', bcc: 'BCC' } as const;

const addresses = z.array(z.string().trim().max(254).pipe(z.email()).transform(email => email.toLowerCase())).max(20);
export const recipientListsSchema = z.object({ to: z.array(z.email()), cc: z.array(z.email()), bcc: z.array(z.email()) });
export const additionalRecipientsSchema = z.object({ to: addresses, cc: addresses, bcc: addresses }).strict().refine(lists => {
  const all = recipientFields.flatMap(field => lists[field]);
  return all.length === new Set(all).size;
}, 'Use each address only once.');
export type RecipientLists = z.infer<typeof recipientListsSchema>;

export function encodeAdditionalRecipients(lists: RecipientLists | undefined): string | null {
  return lists && recipientFields.some(field => lists[field].length) ? JSON.stringify(lists) : null;
}

export function draftRecipients(primary: string, extra: string | null): RecipientLists {
  const lists = extra ? additionalRecipientsSchema.parse(JSON.parse(extra)) : { to: [], cc: [], bcc: [] };
  return { ...lists, to: [primary, ...lists.to] };
}

export interface RecipientIssue {
  field: RecipientField;
  address: string;
  reason: string;
}

export const additionalRecipientDeliveryBlock = 'Sending supports one To address. Remove the additional addresses and save a new revision before approving.';
