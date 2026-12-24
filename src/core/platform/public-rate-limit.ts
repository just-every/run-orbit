/** The network an address belongs to: an IPv4 address itself, and the /64 that one IPv6 line hands out as a whole. */
export function clientNetwork(ip:string){
 if(!ip.includes(':')||ip.includes('.'))return ip;
 const [head,tail]=ip.toLowerCase().split('::').map(part=>part.split(':').filter(Boolean)),groups=head!;
 if(tail)groups.push(...Array<string>(Math.max(0,8-groups.length-tail.length)).fill('0'),...tail);
 return groups.slice(0,4).map(group=>group.replace(/^0+(?=.)/,'')).join(':')+'::/64';
}
/** Durable fixed-minute limits shared by all isolates; identities expire after two minutes. */
export async function publicIdentity(request:Request,now:number){
 const ip=clientNetwork(request.headers.get('CF-Connecting-IP')??'local');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${Math.floor(now/60000)}:${ip}`));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function consumeRateLimit(db:D1Database,key:string,limit:number,now:number):Promise<Response|undefined>{
 const result=await db.batch([
  db.prepare('DELETE FROM public_rate_limits WHERE expires_at<?').bind(now),
  db.prepare('INSERT INTO public_rate_limits(bucket,count,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count').bind(key,now+120000)
 ]);
 const count=(result[1]!.results[0] as {count:number}).count;
 if(count>limit)return new Response(JSON.stringify({error:'Request rate limit exceeded.'}),{status:429,headers:{'Content-Type':'application/json','Retry-After':String(60-Math.floor(now/1000)%60),'Cache-Control':'no-store'}});
}
export async function publicRateLimit(db:D1Database,request:Request,now=Date.now()):Promise<Response|undefined>{
 const pathname=new URL(request.url).pathname;
 // Fictional demo documents are bounded, read-only stories and never write installation state.
 if(['GET','HEAD'].includes(request.method)&&(pathname==='/demo'||pathname.startsWith('/demo/')))return;
 // The Worker dispatches raw /api/ paths to Hono, which decodes routing text.
 // Use that same decoder; decodeURIComponent would also invent route slashes.
 const routedPath=pathname.startsWith('/api/')?getPath(request):pathname;
 const delegation=pathname.startsWith('/api/delegation/v1/');
 const publicForm=routedPath.startsWith('/api/public/forms/');
 // Submissions use their own durable buckets; stateless challenge issuance keeps
 // the general public request limit without consuming a submission allowance.
 if(request.method==='POST'&&/^\/api\/public\/forms\/[a-z0-9][a-z0-9-]{0,79}$/.test(routedPath))return;
 // Signed doors (signals, mail events, calls) verify the sender before they choose its rate bucket: mail-event-rate-limit.ts.
 if(pathname.startsWith('/api/')&&!delegation&&!publicForm)return;
 if(pathname==='/app'||pathname.startsWith('/app/')||pathname.startsWith('/_serverFn/'))return;
 return consumeRateLimit(db,`public:${await publicIdentity(request,now)}`,300,now);
}
import {getPath} from 'hono/utils/url';
