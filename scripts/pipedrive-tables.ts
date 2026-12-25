import {readFile} from 'node:fs/promises';
import {basename, dirname, resolve} from 'node:path';
import {z} from 'zod';
import {parseCsv} from '../src/core/shared/csv';
import {defaultMapping, importRate, type ImportKind} from '../src/core/features/imports/contracts';
import {isDomain, websiteDomain} from '../src/core/features/imports/website';
import {email} from '../src/core/features/imports/source';

const path = z.string().min(1), id = z.string().min(1), destination = z.object({pipeline:z.string(), stage:z.string()}).strict();
/** The files as exported, and every choice the export cannot make for itself. */
export const manifest = z.object({
 account:z.string().min(1).max(100),
 currency:z.string().regex(/^[A-Z]{3}$/),
 files:z.object({organizations:path, people:path, deals:path, activities:path.optional(), notes:path.optional(), leads:path.optional()}).strict(),
 stages:z.record(z.string(), destination),
 owners:z.record(z.string(), z.email().nullable()),
 stopColumns:z.array(z.string().min(1)).default([]),
 mergeCopies:z.object({organizations:z.record(id,id).default({}), people:z.record(id,id).default({})}).strict().prefault({}),
 dealsWithoutValue:z.literal('zero').optional(),
 rates:z.record(z.string().regex(/^[A-Z]{3}$/), importRate).default({}),
 otherCurrencies:z.literal('as-text').optional(),
 leads:destination.optional(),
 visits:z.array(z.string()).default(['Meeting']),
 leaveOut:z.array(z.string()).default([]),
 after:z.never('Remove the “after” line and plan again with a new receipt file. Orbit itself compares the export with what an earlier move brought.').optional(),
}).strict();
export type Choices = z.infer<typeof manifest>;
/** `line` is the row's place in the exported file; `values` keeps the export's own column names. */
export interface Row {line:number; id:string; values:Record<string,string>}
export interface Table {file:string; headers:string[]; rows:Row[]; column:(field:string)=>string|undefined}
export interface Finding {kind:string; file:string; row:number; id:string; reason:string}

export const plain = (header:string) => header.trim().toLowerCase().replace(/[\s_-]+/g,' ');
/** The one column with any of these names, with or without the record type Pipedrive writes before it. */
export function find(headers:string[], ...names:string[]){
 const wanted = names.map(plain);
 for(const name of wanted){const matches = headers.filter(header=>plain(header)===name || plain(header).replace(/^(organization|person|deal|activity|note|lead) /,'')===name); if(matches.length===1) return matches[0];}
 return undefined;
}
const idNames = {organizations:'organization id', people:'person id', deals:'deal id', activities:'activity id', notes:'note id', leads:'lead id'};
const kinds:Partial<Record<keyof typeof idNames,ImportKind>> = {organizations:'company', people:'contact', deals:'deal', notes:'note'};

export async function readTable(manifestPath:string, name:keyof typeof idNames, file:string, read:(bytes:Buffer)=>void):Promise<Table>{
 const bytes = await readFile(resolve(dirname(manifestPath),file)); read(bytes);
 const [headers = [], ...values] = parseCsv(new TextDecoder('utf-8',{fatal:true}).decode(bytes)), title = basename(file);
 if(new Set(headers).size!==headers.length) throw new Error(`${title} has two columns with one name. Export it with unique columns.`);
 const idColumn = headers.find(header=>plain(header)===idNames[name]);
 if(!idColumn) throw new Error(`${title} has no “${idNames[name].replace(/^./,letter=>letter.toUpperCase()).replace(' id',' - ID')}” column. Add it to the columns and export again.`);
 const mapping = kinds[name] ? defaultMapping('pipedrive',kinds[name]!,headers) : {};
 const rows = values.map((cells,index)=>{
  if(cells.length!==headers.length) throw new Error(`${title} row ${index+2} has the wrong number of columns.`);
  const record = Object.fromEntries(headers.map((header,column)=>[header,cells[column].trim()]));
  if(!record[idColumn]) throw new Error(`${title} row ${index+2} has no ID.`);
  return {line:index+2, id:record[idColumn], values:record};
 });
 if(new Set(rows.map(row=>row.id)).size!==rows.length) throw new Error(`${title} lists one ID twice. Export one row for each record.`);
 return {file:title, headers, rows, column:field=>mapping[field]};
}

/** Every address of a person, the work address first. Pipedrive writes several of one label into one cell. */
export function addresses(table:Table, row:Row){
 const columns = table.headers.filter(header=>/^(person )?email\b/.test(plain(header))).sort((a,b)=>Number(/work$/i.test(b))-Number(/work$/i.test(a)));
 const typed = columns.flatMap(column=>row.values[column].split(/[,;]\s*/)).map(value=>value.trim()).filter(Boolean);
 return {columns, typed, valid:[...new Set(typed.flatMap(value=>email(value) ?? []))]};
}
/** The domain Orbit takes from a website, or nothing when it would take none or refuse the row. */
export const website = (value:string) => {const domain = websiteDomain(value); return domain && isDomain(domain) ? domain : '';};

/** Records Orbit would treat as one, because it recognises a company by its website and a person by their email. */
export function copies(rows:Row[], identity:(row:Row)=>string, merged:Record<string,string>, name:(row:Row)=>string){
 const groups = new Map<string,Row[]>();
 for(const row of rows){const key = identity(row); if(key && !merged[row.id]) groups.set(key,[...groups.get(key)??[],row]);}
 return [...groups].filter(([,group])=>group.length>1).map(([key,group])=>({shared:key, records:group.map(row=>({id:row.id,name:name(row)}))}));
}
/** The record that stays keeps its own values and takes the copy's where it has none, as a merge in Pipedrive does. What the copy says differently is told. */
export function mergeRows(table:Table, merged:Record<string,string>){
 const known = new Map(table.rows.map(row=>[row.id,row])), gone:Finding[] = [], differs:Finding[] = [];
 for(const [from,into] of Object.entries(merged)){
  const copy = known.get(from), kept = known.get(into);
  if(!copy || !kept || from===into || merged[into]) throw new Error(`mergeCopies: ${from} into ${into} needs two records in ${table.file}, and the second must stay.`);
  const other = Object.entries(copy.values).filter(([header,value])=>value && kept.values[header] && kept.values[header]!==value && !/ id$/.test(plain(header)));
  for(const [header,value] of Object.entries(copy.values)) if(value && !kept.values[header]) kept.values[header] = value;
  if(other.length) differs.push({kind:'', file:table.file, row:copy.line, id:from, reason:`Merged into ${into}, which keeps its own values. This copy said: ${other.map(([header,value])=>`${header} “${value}”`).join('; ')}.`});
  gone.push({kind:'', file:table.file, row:copy.line, id:from, reason:'The manifest merges this copy into another record. Everything linked to it goes there.'});
 }
 return {rows:table.rows.filter(row=>!merged[row.id]), gone, differs};
}
