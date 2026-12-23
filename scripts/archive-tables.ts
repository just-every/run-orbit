import {open} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {readArchiveStream} from '../src/core/shared/archive-stream-parser';
import type {ArchiveManifest} from '../src/core/shared/archive-transfer-profile';

export type ArchiveRow = Record<string,string|number|null>;
/** Rows by table. A table the archive leaves out, or has no rows for, reads as empty. */
export type ArchiveTables = (table:string) => ArchiveRow[];

/** Read a finished Orbit export: the one `rer export` writes on this computer, or the one downloaded from Settings. */
export async function readArchiveTables(path:string):Promise<ArchiveTables>{
 const file = await open(path), tables = new Map<string,ArchiveRow[]>();
 const add = (table:string,row:ArchiveRow) => {tables.get(table)?.push(row) ?? tables.set(table,[row]);};
 try{
  const start = (await file.read({buffer:Buffer.alloc(200),position:0})).buffer.toString('utf8');
  if(/"format"\s*:\s*"orbit-export"/.test(start)){
   const stream = Readable.toWeb(file.createReadStream({start:0,autoClose:false})) as ReadableStream<Uint8Array>;
   for await(const entry of readArchiveStream(stream,value=>value as ArchiveManifest)) if(entry.kind==='part') for(const {table,row} of entry.part.records) add(table,row);
  } else {
   let expected:Map<string,number>|undefined, parts = 0, closed = false;
   for await(const line of file.readLines({start:0,autoClose:false})){
    if(!line.trim()) continue;
    const record = JSON.parse(line);
    if(!expected){
     if(!Array.isArray(record.tables)) throw new Error('This is not an Orbit export.');
     expected = new Map(record.tables.map((table:{name:string;count:number})=>[table.name,table.count]));
    } else if(record.kind==='part'){
     if(closed || record.index!==parts++) throw new Error('The export has a missing or repeated part. Export again.');
     for(const item of record.items) if(item.kind==='row') add(item.table,item.row); else throw new Error(`The export holds a “${item.kind}” this command does not read.`);
    } else if(record.kind==='closing'){
     closed = true;
     if(record.partCount!==parts) throw new Error('The export is incomplete. Export again.');
    }
   }
   if(!expected || !closed) throw new Error('The export is incomplete. Export again.');
   for(const [table,count] of expected) if((tables.get(table)?.length??0)!==count) throw new Error(`The export holds ${tables.get(table)?.length??0} of ${count} rows of ${table}. Export again.`);
  }
 }finally{await file.close();}
 return table=>tables.get(table)??[];
}
