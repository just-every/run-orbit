import {companyDomainKey} from '../src/core/features/records/identity';
import {z} from 'zod';

const id = z.string().regex(/^\d+$/);
/** Choices the export cannot make for itself. Each one is named by whoever prepares the move. */
export const tableChoices = {
 currency:z.string().regex(/^[A-Z]{3}$/).optional(),
 dealsWithoutAmount:z.literal('zero').optional(),
 mergeCompanies:z.record(id,id).default({}),
 primaryCompany:z.object({contact:z.record(id,id).optional(),deal:z.record(id,id).optional()}).strict().default({}),
 leaveOut:z.object({company:z.array(z.string()).optional(),contact:z.array(z.string()).optional(),deal:z.array(z.string()).optional()}).strict().default({}),
};
type Choices = {[K in keyof typeof tableChoices]:z.infer<typeof tableChoices[K]>};
export type TableKind = 'company'|'contact'|'deal'|'suppression';
export interface Table {headers:string[]; rows:string[][]}
/** `lines` keeps each row's own line in the exported file. */
export interface SettledTable extends Table {
 lines:number[]; changed:boolean;
 merged:{line:number; id:string; into:string}[];
 notes:{line:number; id:string; reason:string}[];
}
export const statusColumn = 'Orbit: deal outcome', currencyColumn = 'Orbit: deal currency';
export const primaryCompanyColumn = /^primary associated company( id)?$/i;

const find = (headers:string[],...names:string[]) => headers.findIndex(header=>names.includes(header.trim().toLowerCase()));
const yes = (value:string|undefined) => value?.trim().toLowerCase()==='true';
export const mergedCompany = (choices:Pick<Choices,'mergeCompanies'>, company:string) => choices.mergeCompanies[company] ?? company;

/** Say in the export's own terms what HubSpot keeps elsewhere: the outcome of a deal, its currency,
 * the primary of several companies, and which of two company records stays. Nothing is guessed. */
export function settleTable(kind:TableKind, table:Table, choices:Choices, file:string):SettledTable {
 const headers = table.headers.slice(), rows = table.rows.map(row=>row.slice()), lines = rows.map((_,index)=>index+2);
 const result:SettledTable = {headers,rows,lines,changed:false,merged:[],notes:[]};
 const record = headers.indexOf('Record ID'), at = (row:string[],column:number) => row[column]?.trim() ?? '';
 if(kind==='suppression' || record<0) return result;
 const change = (row:string[],column:number,value:string) => {if(row[column]!==value){row[column]=value; result.changed=true;}};
 const links = find(headers,'associated company ids');
 if(kind==='company'){
  const known = new Map(rows.map(row=>[at(row,record),row])), name = find(headers,'company name'), domain = find(headers,'company domain name');
  for(const [from,into] of Object.entries(choices.mergeCompanies)){
   const copy = known.get(from), kept = known.get(into);
   if(!copy || !kept || from===into || choices.mergeCompanies[into]) throw new Error(`mergeCompanies: company ${from} into ${into} needs two companies in ${file}, and the second must stay.`);
   // The record that stays keeps its own values and takes the other's where it has none, as a HubSpot merge does.
   for(const [column,value] of copy.entries()) if(value.trim() && !at(kept,column)) change(kept,column,value);
   result.merged.push({line:lines[rows.indexOf(copy)],id:from,into});
  }
  if(result.merged.length){
   const gone = new Set(result.merged.map(item=>item.id));
   for(let index=rows.length-1;index>=0;index--) if(gone.has(at(rows[index],record))){rows.splice(index,1); lines.splice(index,1);}
   result.changed = true;
  }
  if(name>=0 && domain>=0) for(const [index,row] of rows.entries()) if(!at(row,name) && at(row,domain)){
   change(row,name,at(row,domain));
   result.notes.push({line:lines[index],id:at(row,record),reason:'HubSpot has no name for this company. Orbit uses its domain as the name.'});
  }
  return result;
 }
 const primary = headers.findIndex(header=>primaryCompanyColumn.test(header.trim()));
 if(links>=0) for(const [index,row] of rows.entries()){
  const companies = [...new Set(at(row,links).split(';').map(value=>value.trim()).filter(Boolean).map(value=>mergedCompany(choices,value)))];
  if(!companies.length) continue;
  const named = mergedCompany(choices,choices.primaryCompany[kind]?.[at(row,record)] ?? (primary>=0 ? at(row,primary) : ''));
  const chosen = companies.length>1 && companies.includes(named) ? [named] : companies;
  if(chosen.length<companies.length) result.notes.push({line:lines[index],id:at(row,record),
   reason:`Orbit has one company here and keeps the primary, ${named}. Also linked in HubSpot: ${companies.filter(company=>company!==named).join(', ')}.`});
  change(row,links,chosen.join(';'));
 }
 if(kind!=='deal') return result;
 const won = find(headers,'is closed won'), lost = find(headers,'is closed lost'), amount = find(headers,'amount');
 const add = (header:string,value:(row:string[])=>string) => {headers.push(header); for(const row of rows) row.push(value(row)); result.changed=true;};
 if(rows.some(row=>row.length!==headers.length)) return result;
 if(find(headers,'deal status')<0 && won>=0 && lost>=0) add(statusColumn,row=>yes(row[won]) ? 'Won' : yes(row[lost]) ? 'Lost' : 'Open');
 if(find(headers,'currency')<0 && choices.currency) add(currencyColumn,()=>choices.currency!);
 if(amount>=0 && choices.dealsWithoutAmount==='zero') for(const [index,row] of rows.entries()) if(!at(row,amount)){
  change(row,amount,'0');
  result.notes.push({line:lines[index],id:at(row,record),reason:'HubSpot has no amount for this deal. Orbit shows 0 until someone prices it.'});
 }
 return result;
}

/** Companies Orbit would treat as one because they share a website domain, with what tells them apart. */
export function sharedDomains(table:Table){
 const domain = find(table.headers,'company domain name'), name = find(table.headers,'company name'), record = table.headers.indexOf('Record ID');
 const people = find(table.headers,'number of associated contacts'), deals = find(table.headers,'number of associated deals');
 const groups = new Map<string,{id:string;name:string;contacts:string;deals:string}[]>();
 if(domain<0 || record<0) return [];
 for(const row of table.rows){
  const key = companyDomainKey(row[domain]?.trim().toLowerCase().replace(/^www\./,'') || null,[]);
  if(key) groups.set(key,[...groups.get(key)??[],{id:row[record].trim(),name:row[name]??'',contacts:row[people]??'',deals:row[deals]??''}]);
 }
 return [...groups].filter(([,companies])=>companies.length>1).map(([domain,companies])=>({domain,companies}));
}

/** Orbit keeps a filled column as a custom field. HubSpot also writes every column nobody uses. */
export function customColumns(kind:'company'|'contact'|'deal', table:Table, taken:(header:string)=>boolean, choices:Choices, file:string, room:number){
 const leave = new Set(choices.leaveOut[kind] ?? []);
 for(const header of leave) if(!table.headers.includes(header)) throw new Error(`leaveOut.${kind}: ${file} has no column “${header}”.`);
 const filled = table.headers.filter((header,index)=>!taken(header) && !leave.has(header) && table.rows.some(row=>row[index]?.trim()));
 if(filled.length>room) throw new Error(`${file} has ${filled.length} filled columns beyond the ones Orbit has a place for, and Orbit has room for ${room} here. Name at least ${filled.length-room} of these in leaveOut.${kind}: ${filled.join(', ')}.`);
 return filled;
}
