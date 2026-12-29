import type {ActualSend} from './model';
import {combinedStatus} from './send-log';

export interface LoggedRow {
  id:string; contact_id:string|null; email:string; name:string|null; at:string|null; day_only:number;
  subject:string|null; body:string|null; step:string|null; campaign:string|null; status:string|null;
  log:string; log_id:string; fingerprint:string;
}

export const nameKey = (name:string) => name.trim().replace(/\s+/g,' ').toLowerCase();
const details = ['subject','body','step','campaign'] as const;
interface Reading {fingerprint:string; send:ActualSend; files:Set<string>; conflictingNames?:boolean}

const namesDiffer = (a:Reading,b:Reading) => a.send.name && b.send.name && nameKey(a.send.name)!==nameKey(b.send.name);

// Distinct rows retained from one export must stay distinct. Other exports can omit columns.
function compatible(a:Reading, b:Reading) {
  for (const file of a.files) if (b.files.has(file)) return false;
  if (a.conflictingNames || b.conflictingNames || namesDiffer(a,b)) return false;
  return details.every(field=>!a.send[field] || !b.send[field] || a.send[field]===b.send[field]);
}

function combine(first:Reading, next:Reading) {
  for (const file of next.files) first.files.add(file);
  for (const field of details) first.send[field] ??= next.send[field];
  // A fingerprint identifies the recorded send, not the person who used this address.
  if (first.conflictingNames || namesDiffer(first,next)) {
    first.conflictingNames = true;
    first.send.name = null;
  } else first.send.name ??= next.send.name;
  first.send.status = combinedStatus(first.send.status,next.send.status);
}

/** Reconcile copies for this comparison only. A contact can have several different mailboxes. */
export function logHistory(rows:LoggedRow[]) {
  const exact = new Map<string,Reading>(), moments = new Map<string,Reading[]>();
  for (const row of rows) {
    const {id,name,subject,body,step,campaign,status,log,fingerprint} = row;
    const at = row.at ? new Date(row.at).toISOString() : null;
    const send:ActualSend = {source:'log',id,at,dayOnly:Boolean(row.day_only),name,subject,body,step,campaign,status,log};
    const reading = {fingerprint,send,files:new Set([row.log_id])};
    const previous = exact.get(fingerprint);
    if (previous) {
      combine(previous,reading);
      continue;
    }
    exact.set(fingerprint,reading);
    if (!at || send.dayOnly) continue;
    const key = JSON.stringify([row.email,at]), group = moments.get(key) ?? [];
    group.push(reading);
    moments.set(key,group);
  }

  for (const group of moments.values()) {
    // If all the reports coexist in a single file there are no copies left to match.
    if (group.length<2) continue;
    const [file] = group[0]!.files;
    if (group.every(item=>item.files.has(file))) continue;
    // A sparse export must not attach a status or message to an arbitrary recipient.
    // Check all alternatives before combining any, irrespective of load order.
    for (const item of group) {
      const matches:Reading[] = [];
      for (const other of group) {
        if (!compatible(item,other)) continue;
        if (matches.some(match=>!compatible(match,other))) {
          item.send.possibleOverlap = true;
          break;
        }
        matches.push(other);
      }
    }
    const kept:Reading[] = [];
    for (const item of group) {
      if (item.send.possibleOverlap) continue;
      const copy = kept.find(other=>compatible(other,item));
      if (copy) {
        combine(copy,item);
        exact.delete(item.fingerprint);
      } else kept.push(item);
    }
  }
  return [...exact.values()].map(item=>item.send);
}
