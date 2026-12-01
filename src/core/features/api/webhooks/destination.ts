import {resolve4} from 'node:dns/promises';
import {isIPv4} from 'node:net';
import {connect,type ConnectionOptions,type TLSSocket} from 'node:tls';

export class WebhookFailure extends Error {
 constructor(message:string,readonly retryable=false){super(message);}
}

export function webhookEndpoint(value:string){
 let url:URL;
 try{url=new URL(value);}catch{throw new WebhookFailure('Enter a public HTTPS endpoint.');}
 const host=url.hostname;
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||
    !/^https:\/\/[^/@?#]+(?:[/?#]|$)/i.test(value)||/[?#]/.test(value)||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/.test(host)||
    /(?:^|\.)(?:localhost|local|internal|home\.arpa)$/.test(host)){
  throw new WebhookFailure('Enter a public HTTPS hostname and path without credentials, query parameters or fragments.');
 }
 return url;
}

function publicAddress(address:string){
 if(!isIPv4(address))return false;
 const [a,b,c]=address.split('.').map(Number);
 return a!==0&&a!==10&&a!==127&&a<224
  &&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)
  &&!(a===192&&((b===0&&(c===0||c===2))||(b===88&&c===99)||b===168))
  &&!(a===198&&(b===18||b===19||(b===51&&c===100)))&&!(a===203&&b===0&&c===113)
  &&address!=='168.63.129.16';
}

type ResponseHead={status:number;headers:Headers};
type Post=(url:URL,address:string,request:()=>Promise<{headers:Record<string,string>;body:string}>)=>Promise<ResponseHead>;
export type WebhookNetwork={resolve:(hostname:string)=>Promise<string[]>;post:Post};

// The TLS peer is the checked IP, with SNI and certificate validation for the registered hostname.
// Only the response head is needed, and 3xx responses never cause a second request.
export function pinnedPost(dial:(options:ConnectionOptions)=>TLSSocket=connect):Post{
 return (url,address,request)=>new Promise((resolve,reject)=>{
  const socket=dial({host:address,port:Number(url.port||443),servername:url.hostname,rejectUnauthorized:true});
  let received='',wrote=false;
  const finish=(error:Error|null,result?:ResponseHead)=>{
   clearTimeout(timer);
   socket.destroy();
   if(error)reject(error);
   else resolve(result!);
  };
  const networkFailure=()=>finish(new WebhookFailure('Could not complete HTTPS delivery. Check DNS, TLS and receiver availability.',true));
  const timer=setTimeout(networkFailure,5000);
  socket.once('secureConnect',()=>{
   if(!socket.authorized){networkFailure();return;}
   void request().then(({headers,body})=>{
    if(socket.destroyed)return;
    const lines=Object.entries({...headers,Host:url.host,'Content-Length':new TextEncoder().encode(body).length,Connection:'close'}).map(([name,value])=>`${name}: ${value}\r\n`);
    wrote=true;
    socket.write(`POST ${url.pathname} HTTP/1.1\r\n${lines.join('')}\r\n${body}`);
   }).catch(error=>finish(error));
  });
  socket.on('data',chunk=>{
   if(!wrote){networkFailure();return;}
   received+=chunk.toString('latin1');
   const end=received.indexOf('\r\n\r\n');
   if(end>16384||(end<0&&received.length>16384)){networkFailure();return;}
   if(end<0)return;
   try{
    const [line,...raw]=received.slice(0,end).split('\r\n');
    const status=/^HTTP\/1\.[01] ([1-5][0-9]{2})(?: |$)/.exec(line);
    if(!status)throw new Error();
    const headers=new Headers();
    for(const header of raw){
     const split=header.indexOf(':');
     if(split<1)throw new Error();
     headers.append(header.slice(0,split),header.slice(split+1).trim());
    }
    finish(null,{status:Number(status[1]),headers});
   }catch{networkFailure();}
  });
  socket.on('error',networkFailure);
  socket.once('end',networkFailure);
 });
}

export const webhookNetwork:WebhookNetwork={resolve:resolve4,post:pinnedPost()};

export async function resolveDestination(url:URL,network:WebhookNetwork){
 let timer:ReturnType<typeof setTimeout>|undefined,addresses:string[];
 try{
  const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(reject,3000);});
  addresses=await Promise.race([network.resolve(url.hostname),timeout]);
 }catch{throw new WebhookFailure('The endpoint needs a reachable public IPv4 DNS record.',true);}
 finally{clearTimeout(timer);}
 if(!addresses.length||addresses.some(address=>!publicAddress(address))){
  throw new WebhookFailure('The endpoint must resolve only to public IPv4 destinations.');
 }
 return addresses[0];
}
