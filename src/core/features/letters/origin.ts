import type {LetterData} from './contract';

// A letter's draft carries the letter's own id. That makes it one draft by
// construction, and either is found from the other without a second record.

/** Saved letters whose link no longer works. The time is this server's own, in a fixed form. */
const expired=(letter:string)=>`unixepoch(json_extract(${letter}.payload_json,'$.data.expiresAt'))<=unixepoch('${new Date().toISOString()}')`;
export const expiredLetterFence=(draft:string)=>` AND NOT EXISTS(SELECT 1 FROM signals letter
  WHERE letter.id=${draft}.id AND letter.type='client.letter' AND ${expired('letter')})`;

export interface LetterOrigin {source:string;kind:string;name:string;link:string;expires_at?:string;period?:LetterData['period'];expired:boolean}

/** Where a draft came from, when another tool wrote it. */
export async function letterOrigin(db:D1Database,draftId:string):Promise<LetterOrigin|null> {
  const row=await db.prepare(`SELECT coalesce(ss.name,s.source_id) AS source,json_extract(s.payload_json,'$.data') AS data,${expired('s')} AS expired
    FROM signals s LEFT JOIN signal_sources ss ON ss.id=s.source_id WHERE s.id=? AND s.type='client.letter'`)
    .bind(draftId).first<{source:string;data:string;expired:number|null}>();
  if(!row)return null;
  const data=JSON.parse(row.data) as LetterData;
  return {source:row.source,...originFields(data),expired:row.expired===1};
}
export const originFields=(data:LetterData)=>({kind:data.kind,name:data.name,link:data.link,
  ...(data.expiresAt?{expires_at:data.expiresAt}:{}),...(data.period?{period:data.period}:{})});

export const expiredWords=(letter:Pick<LetterOrigin,'source'|'expires_at'>)=>
  `The link in this letter from ${letter.source} expired on ${letter.expires_at}, so Orbit holds the letter.`;
export const expiredNext='Ask that tool for a new letter with a new link. It arrives as its own draft; then discard this one.';
