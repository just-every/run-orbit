import type {D1Sql} from '../../../modules/import-kit/d1/index';
import {sql} from './targets';

/** D1 takes at most 2 MB in one value, and a whole company's move holds more than that. */
const stretchBytes=500_000,encoder=new TextEncoder(),bytes=(text:string)=>encoder.encode(text).byteLength;
export function stretches<T>(rows:T[]):T[][]{
 const parts:T[][]=[];let size=Infinity;
 for(const row of rows){
  const next=bytes(JSON.stringify(row));
  if(size+next>stretchBytes){parts.push([]);size=0;}
  parts.at(-1)!.push(row);size+=next;
 }
 return parts;
}
/** SQLite's lower() changes A to Z only. */
const lower=(text:string)=>text.replace(/[A-Z]/g,letter=>letter.toLowerCase());

/** Stop the transaction when a query no longer gives these rows. Each row counts with its key and the
 * size of its text, and every row that names the person, by a mailbox or an id, with its exact text.
 * The stretches follow each other and the last has no end, so a row that came or went is seen. */
export function unchangedRows(fence:string,{keys,texts}:{keys:string[];texts:string[]},query:string,params:unknown[],rows:Record<string,any>[],names:string[]):D1Sql[]{
 const people=[...new Set(names.map(lower).filter(Boolean))];
 const compare=(columns:string[],where:string,extra:unknown[],values:unknown[][])=>{
  const parts=values.length?stretches(values):[[]];let offset=0;
  return parts.map((part,index)=>{
   const from=offset;offset+=part.length;
   return sql(`INSERT INTO runtime_controls(name,value) SELECT '${fence}',NULL WHERE (SELECT json_group_array(json_array(${columns.join(',')})) FROM (SELECT * FROM (${query}) ${where} ORDER BY ${keys.join(',')} LIMIT ? OFFSET ?))<>?`,...params,...extra,index===parts.length-1?-1:part.length,from,JSON.stringify(part));
  });
 };
 const named=rows.filter(row=>{const text=lower(texts.map(column=>row[column]??'').join('\n'));return people.some(person=>text.includes(person));});
 return [
  ...compare([...keys,...texts.map(column=>`length(CAST(${column} AS BLOB))`)],'',[],rows.map(row=>[...keys.map(key=>row[key]),...texts.map(column=>row[column]===null?null:bytes(row[column]))])),
  ...compare([...keys,...texts],`WHERE EXISTS(SELECT 1 FROM json_each(?) person WHERE instr(lower(${texts.map(column=>`coalesce(${column},'')`).join('||char(10)||')}),person.value)>0)`,[JSON.stringify(people)],named.map(row=>[...keys,...texts].map(column=>row[column]))),
 ];
}
