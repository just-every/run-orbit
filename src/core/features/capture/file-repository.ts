import type {MimeAttachment} from './mime';
import {createId} from '../../shared/ids';
import {tables,type RecordKind} from '../records/shared';

export interface CapturedMailFile {
 id:string;
 entryId:string;
 subject:string;
 occurredAt:string;
 name:string;
 mediaType:string;
 sizeBytes:number|null;
 unavailableReason:string|null;
}

const CHUNK_BYTES=512*1024;
function safeMediaType(value:string){
 return value.length<=128&&/^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/.test(value)?value:'application/octet-stream';
}

export function captureFileStatements(db:D1Database,itemId:string,files:MimeAttachment[]):D1PreparedStatement[]{
 return files.flatMap(file=>{
  const id=createId();
  const name=Array.from(file.name.replace(/[\p{Cc}\p{Cf}\p{Cs}/\\]/gu,'_').trim()).slice(0,240).join('')||'Attachment';
  const statements=[db.prepare('INSERT INTO captured_mail_files(id,capture_item_id,name,media_type,size_bytes,unavailable_reason) VALUES(?,?,?,?,?,?)')
   .bind(id,itemId,name,safeMediaType(file.mediaType),file.bytes?.byteLength??null,file.bytes?null:'The message contains an invalid or unsupported transfer encoding.')];
  if(file.bytes){
   for(let offset=0,ordinal=0;offset<file.bytes.length;offset+=CHUNK_BYTES,ordinal++){
    const chunk=file.bytes.slice(offset,offset+CHUNK_BYTES);
    statements.push(db.prepare('INSERT INTO captured_mail_file_chunks(file_id,ordinal,bytes) VALUES(?,?,?)').bind(id,ordinal,chunk.buffer));
   }
  }
  return statements;
 });
}

// The message's current timeline association owns file visibility, including after a correction or erasure.
const fileOnRecord=`
 FROM timeline_entry_records r
 JOIN timeline_entries t ON t.id=r.timeline_entry_id AND t.kind='signal.recorded'
 JOIN capture_items i ON i.signal_id=t.id AND i.kind='message'
 JOIN captured_mail_files f ON f.capture_item_id=i.id`;
const fileColumns=`f.id,t.id AS entryId,COALESCE(json_extract(t.payload_json,'$.subject'),'') AS subject,t.occurred_at AS occurredAt,
 f.name,f.media_type AS mediaType,f.size_bytes AS sizeBytes,f.unavailable_reason AS unavailableReason`;
const fullOperator=`EXISTS(SELECT 1 FROM operators o WHERE o.id=? AND o.status='active'
 AND NOT EXISTS(SELECT 1 FROM access_collaborators a WHERE a.operator_id=o.id))`;

export class CapturedMailFileRepository {
 constructor(private readonly db:D1Database){}

 async list(kind:RecordKind,id:string,operatorId:string){
  const result=await this.db.prepare(`SELECT ${fileColumns} ${fileOnRecord}
   WHERE r.record_type=? AND r.record_id=? AND ${fullOperator}
   ORDER BY t.occurred_at DESC,t.id,f.id`).bind(kind,id,operatorId).all<CapturedMailFile>();
  return result.results;
 }

 async read(kind:RecordKind,id:string,fileId:string,operatorId:string){
  // Select the bytes and verify the record link and current full-operator class in the same read.
  const {results}=await this.db.prepare(`SELECT ${fileColumns},c.bytes ${fileOnRecord}
   JOIN ${tables[kind]} record ON record.id=r.record_id
   LEFT JOIN captured_mail_file_chunks c ON c.file_id=f.id
   WHERE r.record_type=? AND r.record_id=? AND f.id=? AND f.unavailable_reason IS NULL
   AND ${fullOperator}
   ORDER BY c.ordinal`).bind(kind,id,fileId,operatorId).all<CapturedMailFile&{bytes:number[]|ArrayBuffer|null}>();
  const first=results[0];
  const chunks=results.flatMap(row=>row.bytes===null?[]:[new Uint8Array(row.bytes)]);
  const size=chunks.reduce((total,chunk)=>total+chunk.byteLength,0);
  if(!first||first.sizeBytes!==size)return null;
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){
   bytes.set(chunk,offset);
   offset+=chunk.byteLength;
  }
  return {name:first.name,mediaType:safeMediaType(first.mediaType),bytes};
 }
}
