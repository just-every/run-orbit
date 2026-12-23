import type {ImportPlan} from '../../../modules/import-kit/d1/index';

/** What the owner is asked about before an import: how many people it holds back from email, and at which rates its deals count. */
export function planTotals(plan:ImportPlan){
 const rows=(kind:string)=>plan.entries.filter(entry=>!entry.rejection).flatMap(entry=>entry.effects)
  .filter(effect=>effect.targetKind===kind).map(effect=>(effect.value as {row:Record<string,unknown>}).row);
 const rates=new Map<string,number>();
 for(const deal of rows('deal')){
  const rate=JSON.parse(String(deal.custom_fields_json))['Rate used'];
  if(rate)rates.set(rate,(rates.get(rate)??0)+1);
 }
 // Somebody an earlier import brought has no record in this plan, only the mark that they stay stopped.
 const stayStopped=plan.entries.filter(entry=>entry.source.kind==='contact'&&(entry.source.payload as {held?:boolean}).held===true).length;
 return {heldPeople:stayStopped+rows('contact').filter(person=>person.contactability==='do_not_contact').length,ratesUsed:[...rates].map(([rate,deals])=>({rate,deals}))};
}
