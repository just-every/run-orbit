import type {CapturedMailFile} from '../../../capture/file-repository';
import type {RecordKind} from '../records-api';
import {formatDateTime} from '../formatters';

const noFiles:CapturedMailFile[]=[];

export function filesByEntry(files:CapturedMailFile[]=noFiles){
 const grouped=new Map<string,CapturedMailFile[]>();
 for(const file of files){
  const entry=grouped.get(file.entryId);
  if(entry)entry.push(file);
  else grouped.set(file.entryId,[file]);
 }
 return grouped;
}

export function CapturedFilesList({files,kind,id,showMessage=false}:{files:CapturedMailFile[];kind:RecordKind;id:string;showMessage?:boolean}){
 return <ul className="r-captured-files">{files.map(file=><li key={file.id}>
  {file.unavailableReason?<span>{file.name}</span>:<a href={`/api/v1/records/${kind}/${id}/files/${file.id}`} download>{file.name}</a>}
  {showMessage?<span className="r-muted">{file.mediaType}{file.sizeBytes===null?'':` · ${new Intl.NumberFormat(undefined,{style:'unit',unit:'byte'}).format(file.sizeBytes)}`} · Captured mail · <time dateTime={file.occurredAt}>{formatDateTime(file.occurredAt)}</time> · <a href={`#entry-${file.entryId}`}>{file.subject||'Captured message'}</a></span>:null}
  {file.unavailableReason?<span className="r-muted">{file.unavailableReason}</span>:null}
 </li>)}</ul>;
}

export function CapturedFiles({files,kind,id}:{files:CapturedMailFile[];kind:RecordKind;id:string}){
 if(!files.length)return null;
 return <details className="r-fold r-fold--foot"><summary>Files</summary><div className="r-fold-body">
  <CapturedFilesList files={files} kind={kind} id={id} showMessage/>
 </div></details>;
}
