/** Read only a bounded error envelope. Never surface provider text or credentials. */
/** The browser and the terminal say what to do in their own words. */
export async function archiveTransferError(response:Response,audience:'browser'|'terminal'='terminal'):Promise<Error>{
 const fallback=`Archive operation failed (HTTP ${response.status}). Check Settings › Data › Export and restore and Find unfinished exports or restores before resuming. No completion was confirmed.`;
 const reader=response.body?.getReader();if(!reader)return new Error(fallback);
 let text='',bytes=0;const decoder=new TextDecoder('utf-8',{fatal:true});
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192)return new Error(fallback);text+=decoder.decode(value,{stream:true});}
  const body=JSON.parse(text+decoder.decode());
  if(response.status===409&&body?.code==='archive_export_active'&&typeof body.archiveJobId==='string'&&/^[0-9A-HJKMNP-TV-Z]{26}$/.test(body.archiveJobId))return new Error(audience==='terminal'?'Archive operation failed (HTTP 409). Export '+body.archiveJobId+' retains an immutable snapshot. Open Settings › Data › Export and restore, choose Find unfinished exports, select the saved transfer and resume or discard it.':'Orbit still holds an earlier export and keeps one at a time (HTTP 409). Choose Find unfinished exports and select it by its start time. Download it if you still need it, then press Discard export and prepare a new one with today’s records. A file you have already downloaded stays on your computer.');
  if(response.status===403&&body?.code==='step_up_required')return new Error(audience==='browser'?'Check your email first. Moving customer data needs a fresh confirmation, so Orbit sent you a “Confirm it’s you” message. Open its link in this browser, then press this button again within 10 minutes.':'Archive operation failed (HTTP 403). Open the email confirmation link in your signed-in browser, then retry within 10 minutes. For terminal transfers, save the current session cookie in your private session file.');
  return new Error(fallback);
 }catch{return new Error(fallback);}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
