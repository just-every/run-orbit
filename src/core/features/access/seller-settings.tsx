import {useEffect,useState,type FormEvent} from 'react';
import {api} from '../fold-ui/workspace';
import {assignedSeller,fullTeammate} from './seller-policy';

type Teammate = {id:string;display_name:string;email:string};
type Share = {id:string;subject_id:string;title:string;purpose:string};
type Deal = {id:string;title:string};
type SellerSettingsData = {sellerIds:string[];shares:Share[]};

export function SellerSettings({workspaceId,teammates}:{workspaceId:string;teammates:Teammate[]}) {
  const base=`/api/v2/access/workspaces/${encodeURIComponent(workspaceId)}/sellers`;
  const [data,setData]=useState<SellerSettingsData>();
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState('');
  const [deals,setDeals]=useState<Deal[]>([]);
  const [dealId,setDealId]=useState('');
  const [searchError,setSearchError]=useState('');

  useEffect(()=>{
    let live=true;
    api<SellerSettingsData>(base).then(result=>{if(live)setData(result);}).catch(err=>{if(live)setError(err.message);});
    return ()=>{live=false;};
  },[base]);
  useEffect(()=>{
    if(!data?.sellerIds.length||!query.trim())return;
    let live=true;
    const timer=setTimeout(()=>{
      api<{records:Deal[]}>(`/api/v1/records/opportunity?${new URLSearchParams({q:query})}`)
        .then(result=>{if(live)setDeals(result.records);})
        .catch(err=>{if(live)setSearchError(err.message);});
    },200);
    return ()=>{live=false;clearTimeout(timer);};
  },[query,data?.sellerIds.length]);

  async function save(work:()=>Promise<unknown>,message:string){
    setBusy(true);setNotice('');setError('');
    try {await work();setData(await api<SellerSettingsData>(base));setNotice(message);}
    catch(err){setError((err as Error).message);}
    finally {setBusy(false);}
  }

  function share(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    void save(()=>api(`${base}/shares`,{operatorId:form.get('seller'),dealId,purpose:form.get('purpose')}),'Deal shared.');
  }

  const sellers=teammates.filter(person=>data?.sellerIds.includes(person.id));
  return <section className="operator-surface settings-card" aria-labelledby="seller-access-heading">
    <h2 id="seller-access-heading">Deal access</h2>
    <p>Assigned-only sellers see and edit the deals they own or that you share with them. Changing a deal’s owner removes access for the previous owner unless they have a share.</p>
    {error?<p role="alert">{error}</p>:null}
    {notice?<p role="status">{notice}</p>:null}
    {data?<ul className="settings-rows">{teammates.map(person=><li key={person.id}>
      <div><strong>{person.display_name}</strong><p>{person.email}</p></div>
      <label>Deal access<select aria-label={`Deal access for ${person.email}`} disabled={busy} value={data.sellerIds.includes(person.id)?assignedSeller:fullTeammate}
        onChange={event=>{const role=event.target.value;void save(()=>api(`${base}/${person.id}/profile`,{role},'PUT'),'Deal access updated.');}}>
        <option value={fullTeammate}>Full teammate</option>
        <option value={assignedSeller}>Assigned-only seller</option>
      </select></label>
    </li>)}</ul>:null}
    {!data&&!error?<p role="status">Loading deal access…</p>:null}
    {data&&!teammates.length?<p>Invite a teammate above to set their deal access.</p>:null}
    {sellers.length?<form className="settings-inline-form" onSubmit={share}>
      <label>Seller<select aria-label="Seller" name="seller" required><option value="">Choose a seller</option>{sellers.map(person=><option value={person.id} key={person.id}>{person.display_name}</option>)}</select></label>
      <label>Find a deal<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setDeals([]);setDealId('');setSearchError('');}}/></label>
      <label>Deal to share<select aria-label="Deal to share" required value={dealId} onChange={event=>setDealId(event.target.value)}><option value="">{deals.length?'Choose a deal':'Search by deal title'}</option>{deals.map(deal=><option value={deal.id} key={deal.id}>{deal.title}</option>)}</select></label>
      <label>Reason for sharing<input name="purpose" required maxLength={1000}/></label>
      <button className="operator-button" disabled={busy||!dealId}>Share deal</button>
      {searchError?<p role="alert">{searchError}</p>:null}
    </form>:null}
    {data?.shares.length?<ul className="settings-rows">{data.shares.map(grant=><li key={grant.id}>
      <div><strong>{grant.title}</strong><p>{sellers.find(person=>person.id===grant.subject_id)?.display_name} · {grant.purpose}</p></div>
      <button className="settings-row__action" disabled={busy} onClick={()=>void save(()=>api(`${base}/shares/${grant.id}`,undefined,'DELETE'),'Deal share revoked.')}>Revoke deal share</button>
    </li>)}</ul>:null}
  </section>;
}
