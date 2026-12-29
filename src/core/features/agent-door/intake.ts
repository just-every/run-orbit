import type {PlatformBindings} from '../../platform/assets';
import {fullSeller} from './evidence';
import {ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import {intakePrivacy,inputMailboxes} from '../records/intake-privacy';

/** An approval stores the entire request for later execution. A mixed list
 * must be screened at source before it can wait for a person. Autonomous
 * loads instead discard individual rows before writing the review. */
export async function checkIntake(db:D1Database,args:unknown){
 const privacy=await intakePrivacy(db);
 if(privacy.marked&&(await privacy.matches(inputMailboxes(args))).size)
  throw new ToolRefusal('subject_erased','The request includes an erased address. Nothing was saved. Remove affected rows and their links at source.');
 return privacy;
}
export const intakeReads=(bindings:PlatformBindings)=>async(args:Record<string,unknown>,ctx:ToolContext)=>{
 await fullSeller(bindings,ctx);
 await checkIntake(bindings.DB,args);
 return {'Intake records':args};
};

/** A post-action review retains its display summary. Describe omitted
 * items by position, without quoting any part of their request. */
export async function intakeItems<T>(db:D1Database,items:T[],describe:(item:T)=>string){
 const privacy=await intakePrivacy(db);
 if(!privacy.marked)return items.map(describe);
 const candidates=items.map(inputMailboxes),erased=await privacy.matches(candidates.flat());
 return items.map((item,index)=>candidates[index]!.some(value=>erased.has(value))?'Left out after erasure':describe(item));
}
