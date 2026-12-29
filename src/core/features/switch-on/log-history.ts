import type {ActualSend} from './model';
import {combinedStatus,nameKey,recordedSend} from './send-log';

export interface LoggedRow {
  id:string; contact_id:string|null; email:string; name:string|null; at:string|null; day_only:number;
  subject:string|null; body:string|null; step:string|null; campaign:string|null; status:string|null;
  log:string; log_id:string; fingerprint:string;
}

const details = ['subject','body','step','campaign'] as const;
interface Reading {email:string; prints:Set<string>; send:ActualSend; files:Set<string>; names:Map<string,string>}

/** Everything a reading depends on, without the order or the moment of loading. A blank comes after the words it could stand for. */
const content = ['at','step','campaign','subject','body','name','status','log','day_only','fingerprint'] as const;
function byContent(a:LoggedRow, b:LoggedRow) {
  for (const field of content) {
    const left = a[field], right = b[field];
    if (left===right) continue;
    if (left===null || right===null) return left===null ? 1 : -1;
    return left<right ? -1 : 1;
  }
  return 0;
}

const sameWords = (a:Reading, b:Reading) => details.every(field=>!a.send[field] || !b.send[field] || a.send[field]===b.send[field]);
const namesDiffer = (a:Reading, b:Reading) => a.names.size>0 && b.names.size>0 && ![...a.names.keys()].some(name=>b.names.has(name));
const conflicting = (reading:Reading) => reading.names.size>1;
const couldBeSame = (a:Reading, b:Reading) => sameWords(a,b) && !namesDiffer(a,b);

// Distinct rows retained from one export must stay distinct. Other exports can omit columns.
const mayCopy = (a:Reading, b:Reading) => couldBeSame(a,b) && ![...a.files].some(file=>b.files.has(file));
const compatible = (a:Reading, b:Reading) => mayCopy(a,b) && !conflicting(a) && !conflicting(b);
const saysLess = (a:Reading, b:Reading) => details.some(field=>!a.send[field] && b.send[field]);

function combine(first:Reading, next:Reading) {
  for (const file of next.files) first.files.add(file);
  for (const print of next.prints) first.prints.add(print);
  // A fingerprint identifies the recorded send, not the person who used this address.
  for (const [key,name] of next.names) if (!first.names.has(key)) first.names.set(key,name);
  for (const field of details) first.send[field] ??= next.send[field];
  first.send.status = combinedStatus(first.send.status,next.send.status);
}

/** Match copies of the sends reported for one address at one exact time. */
function matchMoment(group:Reading[]) {
  // A sparse export must not attach a status or message to an arbitrary recipient.
  // Check all alternatives before combining any.
  for (const item of group) {
    const matches:Reading[] = [];
    for (const other of group) {
      if (!mayCopy(item,other)) continue;
      // Where the names conflict, nobody can tell whose send the sparser report describes.
      if ((conflicting(item) || conflicting(other)) && saysLess(item,other)) item.send.possibleOverlap = true;
      if (conflicting(item)) continue;
      if (matches.some(match=>!compatible(match,other))) item.send.possibleOverlap = true;
      matches.push(other);
    }
  }
  const kept:Reading[] = [];
  for (const item of group) {
    const copy = item.send.possibleOverlap ? undefined : kept.find(other=>!other.send.possibleOverlap && compatible(other,item));
    if (copy) combine(copy,item); else kept.push(item);
  }
  return kept;
}

/** A date alone starts at midnight, so its row carries the fingerprint of a send at exactly midnight. It joins that send
 * unless it could as well describe another one that day. */
function placeDay(day:Reading, entries:Reading[]) {
  const [print] = day.prints, midnight = entries.find(entry=>entry.prints.has(print!)), start = Date.parse(day.send.at!);
  const another = midnight && !midnight.send.possibleOverlap && entries.some(entry=>{
    const after = entry.send.at ? Date.parse(entry.send.at)-start : -1;
    return entry!==midnight && !entry.send.possibleOverlap && entry.email===day.email && after>=0 && after<86_400_000 && couldBeSame(entry,day);
  });
  if (another) day.send.possibleOverlap = true;
  return another ? undefined : midnight;
}

/** Reconcile copies for this comparison only. A contact can have several different mailboxes.
 * The same rows give the same history whichever file was loaded first. */
export function logHistory(rows:LoggedRow[]) {
  const exact = new Map<string,Reading>(), names = new Map<string,Map<string,string>>();
  for (const row of [...rows].sort(byContent)) {
    const {id,name,subject,body,step,campaign,status,log} = row;
    const print = recordedSend(row.fingerprint), dayOnly = Boolean(row.day_only);
    const send:ActualSend = {source:'log',id,at:row.at ? new Date(row.at).toISOString() : null,dayOnly,name:null,subject,body,step,campaign,status,log};
    const reading:Reading = {email:row.email,prints:new Set([print]),send,files:new Set([row.log_id]),names:new Map(name ? [[nameKey(name),name]] : [])};
    const key = `${print}:${dayOnly}`, previous = exact.get(key);
    if (previous) combine(previous,reading); else exact.set(key,reading);
    // The names for one send count together, whether or not a row also gave the time of day.
    const given = names.get(print) ?? new Map<string,string>();
    for (const [person,label] of reading.names) if (!given.has(person)) given.set(person,label);
    names.set(print,given);
  }

  const entries:Reading[] = [], days:Reading[] = [], moments = new Map<string,Reading[]>();
  for (const reading of exact.values()) {
    reading.names = new Map(names.get([...reading.prints][0]!));
    if (!reading.send.at) entries.push(reading);
    else if (reading.send.dayOnly) days.push(reading);
    else {
      const key = JSON.stringify([reading.email,reading.send.at]), group = moments.get(key) ?? [];
      group.push(reading);
      moments.set(key,group);
    }
  }
  for (const group of moments.values()) entries.push(...matchMoment(group));
  const timed = [...entries];
  for (const day of days) {
    const send = placeDay(day,timed);
    if (send) combine(send,day); else entries.push(day);
  }
  return entries.map(({send,names:given}):ActualSend=>{
    const labels = [...given.values()].sort();
    return labels.length>1 ? {...send,names:labels} : {...send,name:labels[0] ?? null};
  });
}
