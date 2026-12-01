import {useCallback,useState,type FormEvent} from 'react';
import {RecordSearchField} from '../record-search-field';
import {recordsRequest,type CustomerRecord} from '../records-api';
import {useOperatorResource} from '../use-operator-resource';

const path='settings/deal-webhooks';
const fields={previousStageId:'Previous stage ID',stageId:'New stage ID'};
type Field=keyof typeof fields;
type Subscription={id:string;endpoint:string;company:string;fields:Field[];state:'paused'|'unverified'|'active'|'disabled';authorized:boolean};
type Settings={available:boolean;subscriptions:Subscription[]};
type Delivery={eventId:string;state:'pending'|'sending'|'delivered'|'failed';attempts:number;lastAttemptAt:string|null;failure:string|null};
type History={deliveries:Delivery[];nextCursor:string|null};
const status={paused:'Paused after restore',unverified:'Awaiting verification',active:'Active',disabled:'Disabled'};
const deliveryStatus={pending:'Queued',sending:'Sending',delivered:'Delivered',failed:'Failed'};
const loadSettings=()=>recordsRequest<Settings>(path);
const message=(error:unknown)=>error instanceof Error?error.message:'The webhook operation could not be confirmed.';

function DeliveryHistory({subscription,available}:{subscription:Subscription;available:boolean}){
 const endpoint=`${path}/${subscription.id}/deliveries`;
 const load=useCallback(()=>recordsRequest<History>(endpoint),[endpoint]);
 const {data,error,loading,reload}=useOperatorResource(endpoint,load);
 const [older,setOlder]=useState<History|null>(null);
 const [pending,setPending]=useState(false);
 const [notice,setNotice]=useState(''),[failure,setFailure]=useState('');
 const cursor=older?older.nextCursor:data?.nextCursor;
 async function more(){
  setPending(true);setFailure('');
  try{
   const page=await recordsRequest<History>(`${endpoint}?before=${cursor}`);
   setOlder({deliveries:[...older?.deliveries??[],...page.deliveries],nextCursor:page.nextCursor});
  }catch(error){setFailure(message(error));}finally{setPending(false);}
 }
 async function replay(event:FormEvent<HTMLFormElement>,id:string){
  event.preventDefault();setPending(true);setFailure('');setNotice('');
  try{
   const result=await recordsRequest<{state:string;failure:string|null}>(`${endpoint}/${id}/replay`,'POST');
   if(result.state==='delivered')setNotice('Replay delivered.');
   else setFailure(result.failure??'Replay could not be confirmed.');
   setOlder(null);reload();
  }catch(error){setFailure(message(error));}finally{setPending(false);}
 }
 return <section aria-label={`Delivery history for ${subscription.endpoint}`}>
  <p><button type="button" className="orbit-button orbit-button--quiet" disabled={pending} onClick={()=>{setOlder(null);reload();}}>Refresh history</button></p>
  {loading&&<p role="status">Loading delivery history…</p>}
  {(error||failure)&&<p role="alert">{error?.message??failure}</p>}
  {notice&&<p role="status">{notice}</p>}
  {data?.deliveries.length===0&&<p>No stage changes have been queued for this subscription.</p>}
  <ul>{[...data?.deliveries??[],...older?.deliveries??[]].map(delivery=><li key={delivery.eventId}>
   <strong>{deliveryStatus[delivery.state]}</strong> · {delivery.attempts} {delivery.attempts===1?'attempt':'attempts'}
   <p>Event <code>{delivery.eventId}</code>{delivery.lastAttemptAt&&<> · <time dateTime={delivery.lastAttemptAt}>{new Date(delivery.lastAttemptAt).toLocaleString()}</time></>}</p>
   {delivery.failure&&<p>{delivery.failure}</p>}
   {delivery.state==='failed'&&subscription.state==='active'&&subscription.authorized&&available&&
    <form method="post" action={`/api/v1/${endpoint}/${delivery.eventId}/replay`} onSubmit={event=>void replay(event,delivery.eventId)}>
     <button className="orbit-button orbit-button--quiet" disabled={pending}>Replay delivery</button>
    </form>}
  </li>)}</ul>
  {cursor&&<button type="button" className="orbit-button orbit-button--quiet" disabled={pending} onClick={()=>void more()}>Older deliveries</button>}
 </section>;
}

export function DealWebhooks(){
 const {data,error,loading,reload}=useOperatorResource(path,loadSettings);
 const [company,setCompany]=useState<CustomerRecord|null>(null);
 const [secret,setSecret]=useState('');
 const [notice,setNotice]=useState(''),[failure,setFailure]=useState('');
 const [busy,setBusy]=useState(false),[history,setHistory]=useState<string|null>(null);
 if((error as Error&{status?:number}|null)?.status===403)return null;

 async function run(action:()=>Promise<void>){
  setBusy(true);setFailure('');setNotice('');
  try{await action();reload();}catch(error){setFailure(message(error));}finally{setBusy(false);}
 }
 async function register(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=event.currentTarget,values=new FormData(form);
  await run(async()=>{
   const result=await recordsRequest<{secret:string}>(path,'POST',{
    companyId:company?.id,endpoint:values.get('endpoint'),fields:values.getAll('fields'),
   });
   setSecret(result.secret);setCompany(null);form.reset();
   setNotice('Endpoint registered. Save the signing secret, then verify the endpoint.');
  });
 }
 async function change(event:FormEvent<HTMLFormElement>,subscription:Subscription,action:'verify'|'rotate'|'reconnect'|'disable'){
  event.preventDefault();
  await run(async()=>{
   const result=await recordsRequest<{secret?:string}>(`${path}/${subscription.id}/${action}`,'POST');
   if(result.secret)setSecret(result.secret);
   setNotice(action==='verify'?'Endpoint verified. It will receive future deal stage changes.':
    action==='rotate'?'Signing secret rotated. Update your receiver now.':
    action==='reconnect'?'Save the new signing secret, then verify the endpoint.':'Subscription disabled.');
  });
 }
 return <section className="operator-surface settings-card" aria-labelledby="deal-webhooks">
  <h2 id="deal-webhooks">Deal-stage webhooks</h2>
  <p>Send selected stage IDs to a verified HTTPS endpoint when a deal moves for one company.</p>
  <details>
   <summary>Configure your receiver</summary>
   <p>Use a public HTTPS hostname with an IPv4 DNS record and a path without query parameters. The Worker needs a direct TLS connection to the receiver. Use a DNS-only hostname if your receiver is behind Cloudflare’s proxy. Register it here, then store the signing secret in your receiver before choosing Verify endpoint.</p>
   <p>For every POST, verify that <code>X-Orbit-Webhook-Signature</code> equals <code>v1=</code> followed by the hex HMAC-SHA256 of the timestamp, a period and the raw request body, keyed by your signing secret. The Unix timestamp in seconds comes from <code>X-Orbit-Webhook-Timestamp</code>. Compare signatures in constant time and reject timestamps outside a five-minute window.</p>
   <p>For <code>webhook.challenge</code>, return a 2xx status with the signed body's <code>challenge</code> value in <code>X-Orbit-Webhook-Challenge</code>. For <code>deal.stage_changed</code>, process the body once per <code>id</code> and return 2xx for duplicates. Retries and replays keep the same ID.</p>
  </details>
  {loading&&<p role="status">Loading webhooks…</p>}
  {(error||failure)&&<p role="alert">{error?.message??failure}</p>}
  {notice&&<p role="status">{notice}</p>}
  {secret&&<div>
   <label>Signing secret (shown once)<input type="text" readOnly value={secret} onFocus={event=>event.target.select()}/></label>
   <button className="orbit-button orbit-button--quiet" type="button" onClick={()=>setSecret('')}>Hide signing secret</button>
  </div>}
  {data&&!data.available&&<p>Webhook signing is unavailable. Configure the installation encryption key to register and verify endpoints.</p>}
  {data?.available&&<form className="workbench-form" method="post" action={`/api/v1/${path}`} onSubmit={register}>
   <label>HTTPS endpoint<input name="endpoint" type="url" required maxLength={2048} placeholder="https://example.com/orbit-webhooks"/></label>
   <RecordSearchField kind="company" label="Find company for webhook" onChoose={setCompany} disabled={busy}/>
   {company&&<p>Company: <strong>{company.name}</strong> <button type="button" className="orbit-button orbit-button--quiet" onClick={()=>setCompany(null)}>Clear</button></p>}
   <input type="hidden" name="companyId" value={company?.id??''}/>
   <fieldset><legend>Fields to send</legend>
    {Object.entries(fields).map(([field,label])=><label key={field}><input type="checkbox" name="fields" value={field} defaultChecked={field==='stageId'}/>{label}</label>)}
   </fieldset>
   <button className="orbit-button orbit-button--primary" disabled={busy||!company}>Register endpoint</button>
  </form>}
  {data?.subscriptions.map(subscription=><section className="workbench-form" key={subscription.id}>
   <h3>{subscription.company}</h3>
   <p>{subscription.endpoint}</p>
   <p>{subscription.authorized||subscription.state==='disabled'?status[subscription.state]:'Access withdrawn'} · {subscription.fields.map(field=>fields[field]).join(', ')}</p>
   {([
    ['reconnect','Reconnect endpoint',subscription.state==='paused'&&data.available],
    ['verify','Verify endpoint',subscription.state==='unverified'&&subscription.authorized&&data.available],
    ['rotate','Rotate signing secret',(subscription.state==='active'||subscription.state==='unverified')&&subscription.authorized&&data.available],
    ['disable','Disable subscription',subscription.state!=='disabled'],
   ] as const).map(([action,label,visible])=>visible&&<form key={action} method="post" action={`/api/v1/${path}/${subscription.id}/${action}`} onSubmit={event=>void change(event,subscription,action)}>
    <button className="orbit-button orbit-button--quiet" disabled={busy}>{label}</button>
   </form>)}
   <button type="button" className="orbit-button orbit-button--quiet" aria-expanded={history===subscription.id} onClick={()=>setHistory(history===subscription.id?null:subscription.id)}>{history===subscription.id?'Hide delivery history':'Show delivery history'}</button>
   {history===subscription.id&&<DeliveryHistory subscription={subscription} available={data.available}/>}
  </section>)}
 </section>;
}
