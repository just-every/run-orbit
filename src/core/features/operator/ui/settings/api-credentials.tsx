import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {dealReadFields} from '../../../api/deal-fields';
import {OperatorState} from '../operator-shell';
import {RecipeValue} from '../recipe-snippet';
import {recordsRequest} from '../records-api';
import {useOperatorResource} from '../use-operator-resource';

const path='settings/api-credentials';
const fieldLabels:Record<(typeof dealReadFields)[number],string>={
 title:'Deal title',stage_id:'Stage ID',value_cents:'Value in cents',company_id:'Company ID',
 expected_close_at:'Expected close date',owner_id:'Owner ID',products:'Products',
};
const operationLabels:Record<string,string>={'deal.read':'Read deals','deal.create':'Create deals','deal.update':'Update deals'};
const formatExpiry=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});

type Principal={id:string;display_name:string;email:string;status:string;collaborator:number;setup_owner:number};
type Deal={id:string;title:string;company_name:string|null};
type Credential={
 id:string;name:string;principalId:string;operations:string[];recordIds:string[];
 fields:(typeof dealReadFields)[number][];expiresAt:string;revokedAt:string|null;revision:number;
};
type Issued={credential:Credential;secret:string};
type Definition={name:string;principalId:string;recordIds:string[];fields:string[];expiresInDays:number};
type Review={credential:Credential;action:'rotate'|'revoke'};
type CredentialList={credentials:Credential[];checkedAt:string};

export function ApiCredentialsPanel({operators}:{operators:Principal[]}){
 const [list,setList]=useState<(CredentialList&{receivedAt:number})|null>(null);
 const [listError,setListError]=useState('');
 const [showIssue,setShowIssue]=useState(false),[review,setReview]=useState<Review|null>(null);
 const [issued,setIssued]=useState<Issued|null>(null),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[status,setStatus]=useState('');
 const [dealNames,setDealNames]=useState<Record<string,string>>({});
 const secretHeading=useRef<HTMLHeadingElement>(null);
 const principals=operators.filter(operator=>operator.status==='active'&&!operator.collaborator);

 const reload=useCallback(async()=>{
  setListError('');
  try{setList({...await recordsRequest<CredentialList>(path),receivedAt:performance.now()});}
  catch(failure){setList(null);setListError((failure as Error).message);}
 },[]);

 useEffect(()=>{void reload();},[reload]);

 useEffect(()=>{
  const clearRestoredSecret=(event:PageTransitionEvent)=>{if(event.persisted)setIssued(null);};
  window.addEventListener('pageshow',clearRestoredSecret);
  return ()=>window.removeEventListener('pageshow',clearRestoredSecret);
 },[]);

 useEffect(()=>{if(issued)secretHeading.current?.focus();},[issued]);

 async function change(action:()=>Promise<void>){
  setBusy(true);setError('');setStatus('');setIssued(null);
  try{await action();await reload();}
  catch(failure){
   setError((failure as Error).message);
   const code=(failure as {status?:number}).status;
   if(code===403||code===404||code===409)await reload();
  }finally{setBusy(false);}
 }

 function issue(definition:Definition,deals:Deal[]){
  void change(async()=>{
   setIssued(await recordsRequest<Issued>(path,'POST',{...definition,operations:['deal.read']}));
   setDealNames(current=>({...current,...Object.fromEntries(deals.map(deal=>[deal.id,deal.title]))}));
   setShowIssue(false);
  });
 }

 function confirm(){
  if(!review)return;
  const {credential,action}=review;
  setReview(null);
  void change(async()=>{
   const url=`${path}/${credential.id}/${action}`,body={revision:credential.revision};
   if(action==='rotate')setIssued(await recordsRequest<Issued>(url,'POST',body));
   else{
    await recordsRequest(url,'POST',body);
    setStatus(`${credential.name} was revoked.`);
   }
  });
 }

 return <>
  {error&&<OperatorState kind="error">{error}</OperatorState>}
  {status&&<p role="status">{status}</p>}
  {issued&&<div className="r-confirm" role="region" aria-labelledby="new-api-secret">
   <h3 id="new-api-secret" ref={secretHeading} tabIndex={-1}>Secret for {issued.credential.name}</h3>
   <p role="status">Save this secret in your integration’s credential store. Orbit shows it once.</p>
   <RecipeValue label="API credential secret" value={issued.secret}/>
   <div><button type="button" className="orbit-button orbit-button--secondary" onClick={()=>setIssued(null)}>Done</button></div>
  </div>}
  {listError?<>
   <OperatorState kind="error">{listError}</OperatorState>
   <div><button type="button" className="orbit-button orbit-button--secondary" onClick={()=>void reload()}>Reload credentials</button></div>
  </>:!list?<OperatorState>Loading API credentials…</OperatorState>:<>
   <div><button type="button" className="orbit-button orbit-button--primary" aria-expanded={showIssue} disabled={busy} onClick={()=>{setReview(null);setShowIssue(!showIssue);}}>
    {showIssue?'Close credential form':'New API credential'}
   </button></div>
   {showIssue&&<IssueCredential principals={principals} busy={busy} onIssue={issue}/>}
   {list.credentials.length===0?<p className="settings-card__line">No API credentials yet.</p>:
    <ul className="settings-rows integration-rows" aria-label="API credentials">{list.credentials.map(credential=>{
     const expired=Date.parse(credential.expiresAt)<=Date.parse(list.checkedAt)+performance.now()-list.receivedAt;
     const state=credential.revokedAt?'Revoked':expired?'Expired':'Issued';
     const principal=operators.find(operator=>operator.id===credential.principalId);
     return <li key={credential.id}>
      <div className="integration-row"><div>
       <strong>{credential.name}</strong>
       <p>{state} · Expires <time dateTime={credential.expiresAt}>{formatExpiry.format(new Date(credential.expiresAt))}</time></p>
       <p>Principal: {principal?principal.display_name:'Unavailable operator'}</p>
      </div></div>
      <details>
       <summary>Scope</summary>
       <p>{credential.operations.map(operation=>operationLabels[operation]??operation).join(', ')}</p>
       <p>Fields: {credential.fields.map(field=>fieldLabels[field]).join(', ')}</p>
       <ul className="api-credential-deals" aria-label="Scoped deals">{credential.recordIds.map(id=><li key={id}>
        <a href={`/app/opportunities/${id}`}>{dealNames[id]??id}</a>
       </li>)}</ul>
      </details>
      {!credential.revokedAt&&<div className="api-credential-actions">
       {!expired&&<button type="button" className="orbit-button orbit-button--secondary" disabled={busy} aria-label={`Rotate ${credential.name}`} onClick={()=>setReview({credential,action:'rotate'})}>Rotate</button>}
       <button type="button" className="orbit-button orbit-button--secondary" disabled={busy} aria-label={`Revoke ${credential.name}`} onClick={()=>setReview({credential,action:'revoke'})}>Revoke</button>
      </div>}
      {review?.credential.id===credential.id&&<div className="r-confirm">
       <p>{review.action==='rotate'?'Rotating immediately replaces the current secret and keeps the same scope and expiry.':'Revoking immediately blocks access with this credential.'}</p>
       <div>
        <button type="button" className="orbit-button orbit-button--primary" disabled={busy} onClick={confirm}>{review.action==='rotate'?'Confirm rotation':'Confirm revocation'}</button>
        <button type="button" className="orbit-button orbit-button--secondary" onClick={()=>setReview(null)}>Cancel</button>
       </div>
      </div>}
     </li>;
    })}</ul>}
  </>}
 </>;
}

function IssueCredential({principals,busy,onIssue}:{principals:Principal[];busy:boolean;onIssue:(definition:Definition,deals:Deal[])=>void}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<Deal[]>([]);
 const [error,setError]=useState('');
 const load=useCallback(async()=>{
  const params=new URLSearchParams({q:query});
  return (await recordsRequest<{records:Deal[]}>(`records/opportunity?${params}`)).records;
 },[query]);
 const deals=useOperatorResource('api-credential-deals',load);
 const results=deals.data??[];
 const choices=[...results,...selected.filter(deal=>!results.some(item=>item.id===deal.id))];

 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=new FormData(event.currentTarget),fields=form.getAll('fields').map(String);
  if(!selected.length||!fields.length){setError('Choose at least one deal and one readable field.');return;}
  const name=String(form.get('name')).trim();
  if(!name){setError('Enter a credential name.');return;}
  setError('');
  onIssue({name,principalId:String(form.get('principalId')),recordIds:selected.map(deal=>deal.id),fields,
   expiresInDays:Number(form.get('days'))},selected);
 }

 return <div className="api-credential-issue">
  <form className="workbench-form" role="search" aria-label="Find deals" onSubmit={event=>{
   event.preventDefault();const next=String(new FormData(event.currentTarget).get('query')).trim();
   if(next===query)deals.reload();else setQuery(next);
  }}>
   <label>Find deals<input name="query" type="search" maxLength={500}/></label>
   <div><button type="submit" className="orbit-button orbit-button--secondary">Search deals</button></div>
  </form>
  <form className="workbench-form" method="post" aria-label="Issue API credential" onSubmit={submit}>
   <div className="workbench-form-row">
    <label>Credential name<input name="name" required maxLength={100}/></label>
    <label>Principal<select name="principalId" required defaultValue={principals.find(operator=>operator.setup_owner)?.id}>
     {principals.map(operator=><option key={operator.id} value={operator.id}>{operator.display_name} ({operator.email})</option>)}
    </select></label>
   </div>
   <p>The principal’s current deal access limits what the integration can read.</p>
   <fieldset className="api-credential-options"><legend>Deals</legend>
    {deals.error&&<OperatorState kind="error">{deals.error.message}</OperatorState>}
    {deals.loading&&<OperatorState>Loading deals…</OperatorState>}
    {deals.data?.length===0&&<p>{query?'No deals matched your search.':'Add a deal in Records before issuing a credential.'}</p>}
    {choices.length>0&&<div className="api-credential-choices">
     {choices.map(deal=>{
      const checked=selected.some(item=>item.id===deal.id);
      return <label key={deal.id}><input type="checkbox" checked={checked} disabled={busy||!checked&&selected.length>=100}
       onChange={()=>setSelected(current=>checked?current.filter(item=>item.id!==deal.id):[...current,deal])}/>
       <span>{deal.title}{deal.company_name?` · ${deal.company_name}`:''}</span>
      </label>;
     })}
    </div>}
    <p>{selected.length} of 100 deals selected.</p>
   </fieldset>
   <fieldset className="api-credential-options"><legend>Readable fields</legend>
    {dealReadFields.map(field=><label key={field}><input type="checkbox" name="fields" value={field}/>{fieldLabels[field]}</label>)}
   </fieldset>
   <label className="api-credential-expiry">Expires in (days)<input name="days" type="number" required min={1} max={90} step={1} defaultValue={30}/></label>
   {error&&<OperatorState kind="error">{error}</OperatorState>}
   <div><button type="submit" className="orbit-button orbit-button--primary" disabled={busy||!principals.length}>{busy?'Issuing…':'Issue credential'}</button></div>
  </form>
 </div>;
}
