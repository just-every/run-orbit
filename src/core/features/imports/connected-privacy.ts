import {inputMailboxes,intakePrivacy} from '../records/intake-privacy';
import {erasedSources} from './erased-rows';

const kinds:Record<string,string>={contacts:'contact',persons:'contact',companies:'company',organizations:'company',deals:'deal',notes:'note',tasks:'task',meetings:'meeting',calls:'call'};

/** A connected checkpoint promises the exact provider page. Associations
 * may arrive later, so silently cutting a person here would leave unowned
 * history. Refuse the page before saving any of it. Mixed CSV reviews can
 * instead screen the people and all their links together. */
export async function refusedPage(db:D1Database,namespace:string,resource:string|undefined,rows:Record<string,unknown>[]){
 const privacy=await intakePrivacy(db);
 const addresses=privacy.marked?rows.map(inputMailboxes):[];
 const blocked=await privacy.matches(addresses.flat());
 const kind=resource&&kinds[resource];
 const sources=rows.map(row=>[
  ...kind&&row.id!=null?[{kind,id:String(row.id)}]:[],
  ...kind&&row.person_id!=null?[{kind:'contact',id:String(row.person_id)}]:[],
 ]);
 const marked=kind&&(await db.prepare("SELECT 1 FROM ik_d1_erased_sources WHERE destination='workspace' LIMIT 1").first())
  ?(await erasedSources(db,namespace,sources.flat())).marked:new Set<string>();
 const count=rows.filter((_,index)=>addresses[index]?.some(email=>blocked.has(email))||
  sources[index]!.some(source=>marked.has(source.kind+':'+source.id))).length;
 return count?`${count} source rows matched prior erasures. This page was not loaded. Use a screened CSV export for the remaining rows and their links.`:null;
}
