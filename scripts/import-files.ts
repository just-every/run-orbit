import {parseCsv} from '../src/core/shared/csv';
import {maxFileRows, type ImportFile} from '../src/core/features/imports/contracts';

const fileBytes = 2_000_000;
const cell = (value:string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"','""')}"` : value;
export const writtenCsv = (rows:string[][]) => rows.map(row=>row.map(cell).join(',')).join('\r\n');

/** Orbit reads a limited number of rows from one file. A longer list goes as several files of the same review;
 * `from` is the place of a part's first row in the whole list, counted from 0. */
export function splitFile<File extends ImportFile>(file:File):{file:File; from:number}[]{
 const [headers, ...rows] = parseCsv(file.csv.replace(/^\uFEFF/,''));
 if(rows.length<=maxFileRows && Buffer.byteLength(file.csv)<=fileBytes) return [{file,from:0}];
 const width = (row:string[]) => Buffer.byteLength(writtenCsv([row]))+2, parts:{rows:string[][]; from:number}[] = [];
 let size = Infinity;
 for(const [index,row] of rows.entries()){
  if(size+width(row)>fileBytes || parts.at(-1)!.rows.length>maxFileRows){parts.push({rows:[headers],from:index}); size = width(headers);}
  parts.at(-1)!.rows.push(row); size += width(row);
 }
 return parts.map(({rows,from},part)=>({from,file:{...file,csv:writtenCsv(rows),name:part ? file.name.replace(/(\.[^.]*)?$/,`-${part+1}$1`) : file.name}}));
}
