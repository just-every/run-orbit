import type {PlatformBindings} from '../../platform/assets';
import {fullSeller} from './evidence';
import {checkIntake} from './intake-check';
import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import {intakePrivacy,inputMailboxes} from '../records/intake-privacy';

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
