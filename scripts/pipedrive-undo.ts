import type {Progress} from './move-pipedrive';
import type {RequestOrbit} from './move-hubspot';

interface Undone {job:{state:string}|null; undo?:{dispositions:{targetKind:string; targetId:string; disposition:string; reason:string}[]}}
export interface Kept {kind:string; id:string; reason:string}

/** Take the parts out again, the last one first, because each part builds on the ones before it. What somebody worked on since stays and is named.
 * `save` gets the parts still in Orbit and what stayed so far: a part that is out cannot be asked for again. */
export async function undoMove(request:RequestOrbit, progress:Progress[], tell:(words:string)=>void=()=>{}, save:(left:Progress[],kept:Kept[])=>Promise<void>=async()=>{}, before:Kept[]=[]):Promise<Kept[]>{
 const kept = [...before];
 for(const [out,part] of progress.toReversed().entries()){
  let answer:Undone;
  do {
   const response = await request(`imports/${part.id}/undo`,'POST',{confirmed:true});
   if(!response.ok) throw new Error(`Part ${part.batch+1} is not out of Orbit: HTTP ${response.status} ${await response.text()}`);
   answer = await response.json() as Undone;
  } while(answer.job?.state==='undoing' || answer.job?.state==='rolling_back');
  if(answer.job && !['undone','rolled_back'].includes(answer.job.state)) throw new Error(`Part ${part.batch+1} is not out of Orbit: it is ${answer.job.state}.`);
  kept.push(...(answer.undo?.dispositions ?? []).filter(item=>item.disposition==='retained').map(item=>({kind:item.targetKind,id:item.targetId,reason:item.reason})));
  await save(progress.slice(0,progress.length-out-1),kept);
  tell(`Part ${part.batch+1} is out of Orbit.`);
 }
 return kept;
}
