import {z} from 'zod';
import type {CompanyRelay} from '../../platform/company-relay';
import {stoppedAmong} from '../outreach/company-stop-list';
import {stopAddress} from '../outreach/company-stops';
import {takeStops} from '../outreach/stops';
import {IngestionError} from './contracts';

const address=z.string().trim().min(3).max(320);
/** RECORD-012. `stopped`: people who told that tool to stop. `emails`: people it is about to write to. An empty request checks the connection. */
export const stopExchange=z.object({stopped:z.array(z.object({email:address,at:z.iso.datetime({offset:true})}).strict()).max(50).optional(),emails:z.array(address).max(50).optional()}).strict();

/** A stop said in one tool counts in every tool before its next letter. Only stops travel: permission given in one tool is never passed to another.
 * A connected tool tells its stops here by itself; the rule for them is the one in outreach/stops.ts, the same as when an agent carries them. A
 * line that is no address is passed over: a tool's old list must not hold up the rest of it. */
export async function exchangeStops(db:D1Database,source:{id:string;name:string},body:unknown,relay:CompanyRelay|undefined){
 const parsed=stopExchange.safeParse(body);
 if(!parsed.success){const issue=parsed.error.issues[0]!;throw new IngestionError(400,`Invalid stops request. ${issue.path.join('.')||'body'}: ${issue.message}`);}
 const {taken,already,newer_yes}=await takeStops(db,db,{type:'source',id:source.id},(parsed.data.stopped??[]).map(stop=>({...stop,said_to:source.name})),undefined,relay);
 const asked=(parsed.data.emails??[]).flatMap(email=>{const key=stopAddress(email);return key?[[email,key] as const]:[];});
 const known=asked.length?await stoppedAmong(db,[...new Set(asked.map(([,key])=>key))]):new Map<string,string|null>();
 return {recorded:taken,known:already,lifted:newer_yes.length,stopped:asked.flatMap(([email,key])=>known.has(key)?[{email,since:known.get(key)??null}]:[])};
}
