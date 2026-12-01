import {stripHtml} from './html';
/** A small RFC 5322 / MIME reader for captured mail. It keeps what it read and never guesses. */
export interface Mailbox {name:string;email:string}
export interface MimeEntity {headers:[string,string][];body:string}
export interface MimeAttachment {
 name:string;
 mediaType:string;
 bytes:Uint8Array<ArrayBuffer>|null;
}
export interface ParsedMessage {
 headers:[string,string][];
 header(name:string):string|undefined;
 headerAll(name:string):string[];
 /** Undecoded values: address lists are split on these, never on decoded text. */
 rawHeader(name:string):string|undefined;
 rawHeaderAll(name:string):string[];
 /** The readable text of the message: the first text/plain part, else stripped text/html. */
 text:string;
 attachments:MimeAttachment[];
 /** A delivery-status report's machine-readable part, when the message is one. */
 deliveryStatus?:string;
 /** The returned original message's headers inside a delivery report. */
 returnedHeaders?:[string,string][];
}

function latin1(text:string){
 const bytes=new Uint8Array(text.length);
 for(let index=0;index<text.length;index++)bytes[index]=text.charCodeAt(index);
 return bytes;
}
/** Keep raw octets representable even when the complete message is not UTF-8. */
export interface MimeInput {raw:string;binary?:true}
export function mimeInput(buffer:ArrayBuffer):MimeInput{
 try{return {raw:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buffer)};}
 catch{
  const bytes=new Uint8Array(buffer);
  let raw='';
  for(let offset=0;offset<bytes.length;offset+=16384)raw+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
  return {raw,binary:true};
 }
}
function decodeBytes(bytes:Uint8Array,charset='utf-8'){
 try{return new TextDecoder(charset.trim().toLowerCase()||'utf-8').decode(bytes);}catch{return new TextDecoder('utf-8').decode(bytes);}
}
function quotedPrintable(text:string,header=false){
 const source=header?text.replaceAll('_',' '):text.replace(/=(?:\r\n?|\n)/g,'');
 const bytes=new Uint8Array(source.length);
 let length=0;
 for(let index=0;index<source.length;index++){
  const hex=source[index]==='='?source.slice(index+1,index+3):'';
  if(/^[0-9A-Fa-f]{2}$/.test(hex)){bytes[length++]=parseInt(hex,16);index+=2;}else bytes[length++]=source.charCodeAt(index);
 }
 return bytes.subarray(0,length);
}
function base64(text:string){try{return latin1(atob(text.replace(/[^A-Za-z0-9+/=]/g,'')));}catch{return new Uint8Array();}}

/** RFC 2047 encoded words in header values. */
export function decodeHeader(value:string){
 return value.replace(/(=\?[^?\s]+\?[bBqQ]\?[^?\s]*\?=)(\s+(?==\?))?/g,word=>{
  const match=/^=\?([^?*]+)(?:\*[^?]*)?\?([bBqQ])\?([^?]*)\?=/.exec(word.trim());if(!match)return word;
  return decodeBytes(match[2]!.toLowerCase()==='b'?base64(match[3]!):quotedPrintable(match[3]!,true),match[1]);
 });
}

function splitEntity(raw:string):MimeEntity{
 const separator=/^\r\n?|^\n|(?:\r\n|\n){2}|\r\r/.exec(raw);
 const head=separator?raw.slice(0,separator.index):raw,body=separator?raw.slice(separator.index+separator[0].length):'';
 const headers:[string,string][]=[];
 for(const line of head.split(/\r\n?|\n/)){
  if(/^[ \t]/.test(line)&&headers.length){headers[headers.length-1]![1]+=' '+line.trim();continue;}
  const match=/^([!-9;-~]+):/.exec(line);
  if(match){
   const value=line.slice(match[0].length);
   // Preserve dot-matching's line-separator rejection without retrying the whitespace prefix.
   if(!/[\u2028\u2029]/.test(value))headers.push([match[1]!.toLowerCase(),value.trim()]);
  }
 }
 return {headers,body};
}
const first=(headers:[string,string][],name:string)=>headers.find(([key])=>key===name)?.[1];
/** Split a structured header value into its main value and lowercased parameters. */
export function parameters(value:string|undefined){
 const header=value??'',end=header.indexOf(';'),result:Record<string,string>=Object.create(null);
 if(end<0)return {value:header.trim().toLowerCase(),params:result};
 let start=end+1,quoted=false;
 for(let index=start;index<=header.length;index++){
  const character=header[index];
  if(character==='\\'&&quoted){index++;continue;}
  if(character==='"')quoted=!quoted;
  if(character!==undefined&&(quoted||character!==';'))continue;
  const part=header.slice(start,index),key=/^\s*([^=;\s]+)\s*=/.exec(part);
  start=index+1;
  if(!key)continue;
  const content=part.slice(key[0].length).trim();
  if(content.startsWith('"')){
   const match=/^"((?:[^"\\]|\\.)*)"$/.exec(content);
   if(match)result[key[1]!.toLowerCase()]=match[1]!.replace(/\\(.)/g,'$1');
  }else if(!content.includes('"'))result[key[1]!.toLowerCase()]=content;
 }
 return {value:header.slice(0,end).trim().toLowerCase(),params:result};
}
function bodyText(entity:MimeEntity,binary:boolean){
 const type=parameters(first(entity.headers,'content-type')??'text/plain'),encoding=(first(entity.headers,'content-transfer-encoding')??'').toLowerCase();
 if(encoding==='base64')return decodeBytes(base64(entity.body),type.params.charset);
 if(encoding==='quoted-printable')return decodeBytes(quotedPrintable(entity.body),type.params.charset);
 return binary?decodeBytes(latin1(entity.body),type.params.charset):entity.body;
}
function* multipart(body:string,boundary:string){
 const escaped=boundary.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&');
 const delimiters=new RegExp('(?:^|\\r\\n|\\r|\\n)--'+escaped+'(--)?[ \\t]*(?=\\r|\\n|$)','g');
 let start:number|null=null;
 for(const match of body.matchAll(delimiters)){
  if(start!==null)yield splitEntity(body.slice(start,match.index));
  if(match[1])return;
  const end=match.index+match[0].length;
  start=end+(body.startsWith('\r\n',end)?2:end<body.length?1:0);
 }
 if(start!==null)yield splitEntity(body.slice(start));
}
/** Read signed Inbound Parse fields without the UTF-8 conversion of Request.formData(). */
export function inboundMimeFields(buffer:ArrayBuffer,contentType:string){
 const {value,params}=parameters(contentType),boundary=params.boundary;
 if(value!=='multipart/form-data'||!boundary||boundary.length>70)return {};
 const {raw,binary}=mimeInput(buffer);
 let email:MimeInput|undefined,envelope:string|undefined;
 for(const entity of multipart(raw,boundary)){
  const disposition=parameters(first(entity.headers,'content-disposition'));
  if(disposition.value!=='form-data')continue;
  if(disposition.params.name==='email')email??={raw:entity.body,binary};
  if(disposition.params.name==='envelope')envelope??=binary?decodeBytes(latin1(entity.body)):entity.body;
  if(email&&envelope!==undefined)break;
 }
 return {email,envelope};
}
function fileName(params:Record<string,string>,key:string){
 const unescape=(value:string)=>value.replace(/%([a-f\d]{2})/gi,(_encoded,byte:string)=>String.fromCharCode(parseInt(byte,16)));
 const extended=params[key+'*']??params[key+'*0*'];
 const firstSegment=extended&&/^([^']*)'[^']*'(.*)$/.exec(extended);
 if(firstSegment){
  let filename=unescape(firstSegment[2]!);
  if(params[key+'*']===undefined)for(let index=1;;index++){
   const segment=`${key}*${index}`;
   if(params[segment+'*']!==undefined)filename+=unescape(params[segment+'*']!);
   else if(params[segment]!==undefined)filename+=params[segment];
   else break;
  }
  return decodeBytes(latin1(filename),firstSegment[1]);
 }
 if(params[key+'*0']!==undefined){
  let filename='';
  for(let index=0;params[`${key}*${index}`]!==undefined;index++)filename+=params[`${key}*${index}`];
  return decodeHeader(filename);
 }
 return params[key]?decodeHeader(params[key]):undefined;
}
interface AttachmentPart {entity:MimeEntity;name:string;mediaType:string;cid:string;explicit:boolean}
interface Walk {plain?:string;html?:string;deliveryStatus?:string;returnedHeaders?:[string,string][];parts?:AttachmentPart[];inlineIds:Set<string>;binary:boolean}
function attachmentBytes(body:string,encoding:string,binary:boolean){
 if(encoding==='base64'){
  try{return latin1(atob(body.replace(/[ \t\r\n]/g,'')));}catch{return null;}
 }
 if(encoding==='quoted-printable')return quotedPrintable(body);
 if(encoding===''||['7bit','8bit','binary'].includes(encoding))return binary?latin1(body):new TextEncoder().encode(body);
 return null;
}
const contentId=(value:string)=>value.trim().replace(/^<|>$/g,'').toLowerCase();
function walk(entity:MimeEntity,found:Walk,depth=0,inReport=false){
 if(depth>8)return;
 const type=parameters(first(entity.headers,'content-type')??'text/plain'),disposition=parameters(first(entity.headers,'content-disposition'));
 const name=fileName(disposition.params,'filename')??fileName(type.params,'name');
 const reportPart=inReport&&['message/delivery-status','text/rfc822-headers','message/rfc822'].includes(type.value);
 if(!reportPart&&(disposition.value==='attachment'||name)){
  found.parts?.push({entity,name:name??'Attachment',mediaType:type.value,cid:contentId(first(entity.headers,'content-id')??''),explicit:disposition.value==='attachment'});
  return;
 }
 if(type.value.startsWith('multipart/')&&type.params.boundary&&type.params.boundary.length<=70){
  for(const part of multipart(entity.body,type.params.boundary))walk(part,found,depth+1,inReport||type.value==='multipart/report');
  return;
 }
 if(type.value==='message/delivery-status'){found.deliveryStatus??=bodyText(entity,found.binary);return;}
 if(type.value==='text/rfc822-headers'){found.returnedHeaders??=splitEntity(bodyText(entity,found.binary)+'\n\n').headers;return;}
 if(type.value==='message/rfc822'){const inner=splitEntity(bodyText(entity,found.binary));found.returnedHeaders??=inner.headers;return;}
 if(type.value==='text/plain')found.plain??=bodyText(entity,found.binary);
 else if(type.value==='text/html'){
  const html=bodyText(entity,found.binary);
  if(found.parts)for(const tag of html.matchAll(/<[^<>]*>/g)){
   for(const match of tag[0].matchAll(/\bcid:([^\s"'<>),]+)/gi)){
    try{found.inlineIds.add(contentId(decodeURIComponent(match[1]!)));}catch{found.inlineIds.add(contentId(match[1]!));}
   }
  }
  found.html??=stripHtml(html);
 }
}

const addressHeaders=new Set(['from','sender','reply-to','to','cc','bcc']);
const all=(headers:[string,string][],name:string)=>headers.filter(([key])=>key===name.toLowerCase()).map(([,value])=>value);
export function parseMessage(raw:string,options:{attachments?:boolean;binary?:boolean}={}):ParsedMessage{
 const entity=splitEntity(raw),found:Walk={parts:options.attachments?[]:undefined,inlineIds:new Set(),binary:options.binary??false};walk(entity,found);
 const attachments=(found.parts??[]).filter(part=>part.explicit||!found.inlineIds.has(part.cid)).map(({entity,name,mediaType})=>({
  name,mediaType,bytes:attachmentBytes(entity.body,(first(entity.headers,'content-transfer-encoding')??'').toLowerCase(),found.binary)
 }));
 const headers=entity.headers.map(([name,value])=>[name,addressHeaders.has(name)?decodeAddressList(value):decodeHeader(value)] as [string,string]);
 return {headers,header:name=>first(headers,name.toLowerCase()),headerAll:name=>all(headers,name),rawHeader:name=>first(entity.headers,name.toLowerCase()),rawHeaderAll:name=>all(entity.headers,name),
  text:(found.plain??found.html??'').replace(/\r\n?/g,'\n'),attachments,deliveryStatus:found.deliveryStatus,returnedHeaders:found.returnedHeaders};
}

/** Split an address list on its own commas; quoted strings, comments and angle addresses keep theirs. */
function listItems(value:string){
 const items:string[]=[];let current='',quoted=false,angle=false,depth=0;
 for(const character of value){
  if(character==='"'&&depth===0)quoted=!quoted;
  else if(!quoted&&character==='(')depth++;
  else if(!quoted&&character===')'&&depth)depth--;
  else if(!quoted&&depth===0&&character==='<')angle=true;
  else if(!quoted&&depth===0&&character==='>')angle=false;
  if(character===','&&!quoted&&!angle&&depth===0){items.push(current);current='';}else current+=character;
 }
 items.push(current);
 return items;
}
const unquote=(phrase:string)=>phrase.trim().replace(/^"(.*)"$/,'$1').replace(/\\(.)/g,'$1').trim();
/** RFC 2047 words are display text only: decode a mailbox's phrase and quote it, so it can never become list structure. */
function decodeAddressList(value:string){
 return listItems(value).map(item=>{
  const angled=/^(.*)(<[^<>]+>\s*)$/.exec(item);if(!angled)return item;
  const name=decodeHeader(unquote(angled[1]!));
  return name===unquote(angled[1]!)?item:`${/^\s/.test(item)?' ':''}"${name.replace(/["\\]/g,'\\$&')}" ${angled[2]}`;
 }).join(',');
}

/**
 * Parse an undecoded address list. A mailbox without a valid address is dropped, never repaired.
 * Encoded words are decoded only inside a display name, after the list is split.
 */
export function mailboxes(value:string|undefined):Mailbox[]{
 if(!value)return [];
 const result:Mailbox[]=[];
 for(const item of listItems(value)){
  const withoutComments=item.replace(/\([^()]*\)/g,' ').trim(),angled=/^(.*)<([^<>]+)>\s*$/.exec(withoutComments);
  const email=(angled?angled[2]!:withoutComments).trim().toLowerCase(),name=angled?decodeHeader(unquote(angled[1]!)):'';
  if(/^[^\s@<>()",;]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))result.push({name,email});
 }
 return result;
}
