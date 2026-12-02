import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const base='/api/v1/imports';

async function jsonResponse(response) {
 if (!response.ok()) {
  const body=await response.json().catch(()=>null);
  throw new Error(`Orbit import HTTP ${response.status()}${body?.error?`: ${body.error}`:''}`);
 }
 return response.json();
}

/** Use the owner's current Orbit browser session. The file is sent only to this Orbit origin. */
export function pipedriveExport(request,origin,raw,fullAccess=[]) {
 const url=new URL(origin);
 if (url.origin!==origin||!['http:','https:'].includes(url.protocol)) throw new Error('Supply the exact Orbit origin.');
 const query=new URLSearchParams(fullAccess.map(id=>['full_access',id]));
 return {
  file:async (action,fingerprint)=>jsonResponse(await request.post(`${origin}${base}/pipedrive/export/${action}?${query}`,{
   headers:{Origin:origin,'Content-Type':'application/json',...fingerprint?{'If-Match':`"${fingerprint}"`}:{}},
   data:raw,maxRedirects:0,timeout:60_000,
  })),
  async apply(id,fingerprint) {
   if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)||!/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error('Supply the saved review ID and fingerprint.');
   const deadline=Date.now()+8*60_000;
   let previous=-1;
   do {
    const result=await jsonResponse(await request.post(`${origin}${base}/${id}/apply`,{
     headers:{Origin:origin},data:{fingerprint,confirmed:true},maxRedirects:0,timeout:60_000,
    }));
    const {job}=result;
    if (job.state==='completed') return {id,jobId:job.id,state:job.state,counts:job.counts};
    if (!['queued','applying'].includes(job.state)||job.checkpoint<=previous) throw new Error(`Review ${id} stopped at checkpoint ${job.checkpoint} (${job.state}). Consult Orbit’s saved import history.`);
    previous=job.checkpoint;
   } while(Date.now()<deadline);
   throw new Error(`Review ${id} hit the time limit. Resume the same review and fingerprint to continue.`);
  },
 };
}

async function main() {
 const [mode,origin,state,path,...args]=process.argv.slice(2);
 if (!origin||!state||!path||!['inspect','prepare','preview','apply'].includes(mode)) throw new Error(
  'Usage: node scripts/import-pipedrive.mjs <inspect|prepare|preview|apply> <orbit-origin> <session-state.json> <export.json or saved-preview.json> [prepare fingerprint] [approved source user IDs...]',
 );
 const {request}=await import('@playwright/test');
 const context=await request.newContext({storageState:state});
 try {
  const raw=await readFile(path,'utf8');
  const configuration=mode==='prepare'?args.slice(1):args;
  const client=pipedriveExport(context,origin,raw,configuration);
  if (mode==='apply') {
   const preview=JSON.parse(raw),result=await client.apply(preview.id,preview.fingerprint);
   const {receipt}=preview;
   for (const row of receipt.rows) if (row.status==='ready') row.status='carried';
   for (const count of Object.values(receipt.counts)) {count.carried+=count.ready;count.ready=0;}
   console.log(JSON.stringify({...result,receipt,diagnostics:preview.diagnostics},null,2));
  } else {
   console.log(JSON.stringify(await client.file(mode,mode==='prepare'?args[0]:undefined),null,2));
  }
 } finally {
  await context.dispose();
 }
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(error=>{
 // Playwright request errors can contain headers and request bodies.
 console.error(error.message.startsWith('Orbit import HTTP')||!error.message.includes('Call log:')?error.message:'Orbit import request failed. Diagnose the destination connection and retry the saved review.');
 process.exitCode=1;
});
