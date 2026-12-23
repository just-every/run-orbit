import {mailboxTokens} from '../src/core/features/records/suppression';
import {mailStopReasons} from '../src/core/shared/mail-stop';
import type {ArchiveRow} from './archive-tables';

/** What the record of a stop itself says: when and where they said it. An older one says nothing but its own time. `asked` marks the person's
 * own wish, where no other record says so; Orbit never keeps their words here. */
export interface Heard {since:string; at?:string; said_to?:string; asked:boolean}
type Tables = (table:string) => ArchiveRow[];
const read = (value:unknown):Record<string,any> => value ? JSON.parse(String(value)) : {};
const key = (address:unknown) => String(address??'').trim().toLowerCase();

/** Orbit keeps a stop under a token, never under the address. Every address the export knows is tried against them, so the stops
 * of people who are no contact are found too. What is left over is counted: those addresses are nowhere in the export. */
export async function addressStops(tables:Tables){
 const audit = tables('audit_entries'), cleared = new Set(audit.filter(row=>row.action==='contact.suppression_cleared').flatMap(row=>(read(row.details_json).proofs??[]) as string[]));
 const heard = new Map<string,Heard>();
 for(const row of audit.filter(row=>row.action==='contact.suppressed' && !cleared.has(String(row.id))).toSorted((a,b)=>String(a.occurred_at).localeCompare(String(b.occurred_at)))){
  const token = String(row.entity_id), before = heard.get(token), {at,said_to,asked} = read(row.details_json);
  // The time and the place belong together: the newest that is known counts.
  const said = at && at>=(before?.at??'') ? {at,said_to} : {at:before?.at,said_to:before?.said_to};
  heard.set(token,{...said,since:before?.since??String(row.occurred_at),asked:asked===true || !!before?.asked});
 }
 // An import names the addresses its file held back, and which of them had asked themselves.
 const imported = new Map<string,string>();
 for(const {emails=[],asked=[]} of tables('crm_import_stops').map(row=>read(row.value_json))) for(const address of emails) if(!imported.has(key(address))) imported.set(key(address),mailStopReasons[asked.includes(address) ? 'asked' : 'held']);
 const people = new Map<string,unknown>([
  ...tables('record_aliases').filter(row=>row.record_type==='contact').map(row=>[key(row.identity_key),row.survivor_id] as const),
  ...tables('contacts').map(row=>[key(row.email),row.id] as const),
 ]);
 const known = new Set([...people.keys(),...imported.keys(),
  ...['outbound_messages','record_mail_outbound_messages'].flatMap(tables).map(row=>key(row.recipient_email)),
  ...tables('unlinked_replies').map(row=>key(row.sender)),...tables('signals').map(row=>key(read(row.payload_json).email))].filter(address=>address.includes('@')));
 const tokensOf = await mailboxTokens(tables('privacy_matching_contexts') as {context_id:string;matching_key:string}[]);
 const stops = new Map<string,Heard>(), found = new Set<string>();
 for(const address of known) for(const token of await tokensOf(address)){
  const stop = heard.get(token);
  if(stop){found.add(token); stops.set(address,stop);}
 }
 // One address has one token in each privacy context, so the largest group is the number of addresses.
 const left = Map.groupBy([...heard.keys()].filter(token=>!found.has(token)),token=>token.split(':')[0]);
 return {stops,imported,people,withoutAddress:Math.max(0,...[...left.values()].map(tokens=>tokens.length))};
}

/** The newest word on a newsletter. It is not the same as Do not contact: somebody may refuse the one and still be a client. */
export function newsletters(tables:Tables){
 const said = {'marketing.consent-recorded':'agreed','marketing.consent-withdrawn':'refused'} as const;
 return new Map(tables('audit_entries').filter(row=>row.entity_type==='contact' && String(row.action) in said).toSorted((a,b)=>String(a.occurred_at).localeCompare(String(b.occurred_at)))
  .map(row=>[row.entity_id,said[row.action as keyof typeof said]]));
}
