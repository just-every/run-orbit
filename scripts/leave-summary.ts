import type {ArchiveRow} from './archive-tables';
import type {FileRow} from './leave-files';
import {dealAmount} from './leave-money';

type Files = Record<string,FileRow[]>;

/** The totals to hold against Orbit's own pages, and what the files leave behind. */
export function leaveCounts(files:Files, currency:string, withoutAddress:number, unused:Map<string,number>){
 const deals = Object.fromEntries(Object.entries(Object.groupBy(files.deals,deal=>String(deal.status))).map(([status,group])=>{
  const priced = group!.filter(deal=>deal.amount!=='');
  return [status,{deals:group!.length,amount:dealAmount(Math.round(priced.reduce((sum,deal)=>sum+Number(deal.amount)*100,0))),withoutAmount:group!.length-priced.length}];
 }));
 const letters = (test:(mail:FileRow)=>boolean) => files.emails.filter(test).length;
 return {rows:Object.fromEntries(Object.entries(files).map(([name,rows])=>[name,rows.length])),currency,deals,
  emails:{sent:letters(mail=>mail.direction==='sent' && !!mail.occurred_at),received:letters(mail=>mail.direction==='received'),neverSent:letters(mail=>mail.direction==='sent' && !mail.occurred_at)},
  notToBeWrittenTo:{addresses:files.stops.length,peopleWithoutAddress:files.contacts.filter(person=>person.may_email==='no' && !person.email).length,stopsWithoutKnownAddress:withoutAddress},
  notInTheFiles:Object.fromEntries([...unused].toSorted(([a],[b])=>a.localeCompare(b)))};
}

const mappings = {
 stops:{kind:'suppression',mapping:{email:'email',reason:'why'}},
 companies:{kind:'company',mapping:{id:'id',name:'name',domain:'website',owner:'owner',description:'description'}},
 contacts:{kind:'contact',mapping:{id:'id',name:'name',email:'email',phone:'phone',job_title:'job_title',company_ids:'company_id',dnc:'why_not',owner:'owner',description:'description'}},
 deals:{kind:'deal',pipeline:'pipeline',mapping:{id:'id',title:'title',status:'status',stage:'stage',amount:'amount',currency:'currency',close_date:'expected_close',closed_at:'closed_at',created_at:'created_at',
  company_ids:'company_id',contact_ids:'contact_ids',owner:'owner',description:'description'}},
 notes:{kind:'note',mapping:{id:'id',text:'text',occurred_at:'occurred_at',company_ids:'company_ids',contact_ids:'contact_ids',deal_ids:'deal_ids',owner:'written_by'}},
 calls:{kind:'call',mapping:{id:'id',text:'text',occurred_at:'occurred_at',duration:'minutes',company_ids:'company_ids',contact_ids:'contact_ids',deal_ids:'deal_ids',owner:'written_by'}},
 meetings:{kind:'meeting',mapping:{id:'id',text:'text',occurred_at:'occurred_at',duration:'minutes',company_ids:'company_ids',contact_ids:'contact_ids',deal_ids:'deal_ids',owner:'written_by'}},
 emails:{kind:'email',mapping:{id:'id',title:'subject',text:'text',occurred_at:'occurred_at',direction:'direction',company_ids:'company_ids',contact_ids:'contact_ids',deal_ids:'deal_ids'}},
 tasks:{kind:'task',mapping:{id:'id',title:'title',text:'notes',due_at:'due_at',status:'status',priority:'priority',task_type:'type',company_ids:'company_ids',contact_ids:'contact_ids',deal_ids:'deal_ids',owner:'owner'}},
} as const;

/** With this beside them, the CSV move command reads the same files again. Everybody Orbit does not write to is in stops.csv, which always wins. */
export function leaveManifest(files:Files, workspace:ArchiveRow){
 const fields = (rows:FileRow[]) => Object.fromEntries([...new Set(rows.flatMap(row=>Object.keys(row)))].filter(name=>name.startsWith('Field: ')).map(name=>[name,name.slice(7)]));
 return {account:String(workspace.name).slice(0,100),
  files:Object.entries(mappings).filter(([name])=>files[name].length).map(([name,{mapping,...file}])=>({...file,path:`${name}.csv`,mapping,customFields:{...fields(files[name]),...name==='deals' ? {close_reason:'Close reason'} : {}}})).map(({customFields,...file})=>
   Object.keys(customFields).length ? {...file,customFields} : file),
  stages:Object.fromEntries(files.deals.map(({pipeline,stage})=>[`${pipeline} / ${stage}`,{pipeline,stage}])),
  owners:Object.fromEntries(files.sellers.map(({email,status})=>[email,status==='active' ? email : null])),
  contactability:'confirmed_contactable'};
}
