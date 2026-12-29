import {lastErasure} from './erasure-identity';
import {erasedMailboxAction,privacyMatcher} from './suppression';

/** Use the same whole-mailbox boundaries as capture and native erasure. */
export function textMailboxes(text:string){
 // Walk out from each @: an allowed-character run without @ is never rescanned.
 // Each interval between @ signs is visited at most once from either end.
 const found:string[]=[];
 for(let at=text.indexOf('@');at!==-1;at=text.indexOf('@',at+1)){
  let start=at,end=at+1;
  while(start>0&&/[a-z0-9.!#$%&'*+/=?^_`{|}~-]/i.test(text[start-1]!))start--;
  if(start===at||text[start-1]==='@'||!/[a-z0-9]/i.test(text[end]??''))continue;
  while(end<text.length&&/[a-z0-9_.-]/i.test(text[end]!))end++;
  if(text[end]==='@')continue;
  // A sentence's single terminal period is a boundary; suffixes and repeated dots are not.
  if(text[end-1]==='.'&&text[end-2]!=='.')end--;
  found.push(text.slice(start,end));
 }
 return found.map(value=>value.toLowerCase());
}

/** Work from the values themselves. JSON escapes before a mailbox (for
 * instance a newline in a CSV field) would otherwise change its boundary. */
export function inputMailboxes(value:unknown):string[]{
 if(typeof value==='string')return textMailboxes(value);
 if(!value||typeof value!=='object')return [];
 return Object.entries(value).flatMap(([key,item])=>[...textMailboxes(key),...inputMailboxes(item)]);
}

/** Check a batch in memory. Only the existing installation's erasure receipts
 * count, never an unsubscribe or a missing-permission hold. A concurrent
 * deletion makes the entire prepared write stale, including its originals. */
export async function intakePrivacy(db:D1Database){
 const state=await db.prepare(`SELECT ${lastErasure} AS epoch,EXISTS(SELECT 1 FROM audit_entries WHERE action=?) AS marked`)
  .bind(erasedMailboxAction).first<{epoch:string|null;marked:number}>();
 if(!state)throw Error('Could not check prior erasures.');
 const marked=!!state.marked;
 const fence=db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'intake_erasure',NULL WHERE ${lastErasure} IS NOT ?`).bind(state.epoch);
 async function matches(addresses:Iterable<string>){
  const found=new Set<string>();
  if(!marked)return found;
  const normalized=[...new Set(Array.from(addresses,value=>value.trim().toLowerCase()).filter(Boolean))];
  if(!normalized.length)return found;
  const match=await privacyMatcher(db,[]);
  for(let from=0;from<normalized.length;from+=1000){
   const batch=normalized.slice(from,from+1000),tokens:string[][]=[];
   for(let at=0;at<batch.length;at+=32)tokens.push(...await Promise.all(batch.slice(at,at+32).map(match)));
   const receipts=new Set((await db.prepare('SELECT DISTINCT entity_id FROM audit_entries WHERE action=? AND entity_id IN(SELECT value FROM json_each(?))')
    .bind(erasedMailboxAction,JSON.stringify(tokens.flat())).all<{entity_id:string}>()).results.map(row=>row.entity_id));
   tokens.forEach((keys,index)=>{if(keys.some(key=>receipts.has(key)))found.add(batch[index]!);});
  }
  return found;
 }
 return {fence,matches,marked};
}
