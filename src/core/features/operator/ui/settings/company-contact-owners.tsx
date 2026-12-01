import {useCallback,useState} from 'react';
import {companyOwnerModeNames,companyOwnerModes,type CompanyOwnerMode,type CompanyOwnerRulePreview} from '../../../ownership/company-rule-types';
import {RecordSearchField} from '../record-search-field';
import {recordsRequest} from '../records-api';
import {useOperatorResource} from '../use-operator-resource';

export function CompanyContactOwners(){
 const [company,setCompany]=useState<{id:string;name:string}|null>(null);
 return <section className="operator-surface settings-card" aria-labelledby="company-contact-owners">
  <h2 id="company-contact-owners">Assign contacts from their company</h2>
  <p className="settings-card__line">Choose a company to manage how it assigns owners to its primary contacts.</p>
  <RecordSearchField kind="company" label="Find a company for owner rules" onChoose={record=>setCompany({id:record.id,name:record.name??'Unnamed company'})}/>
  {company&&<CompanyRule key={company.id} company={company}/>}
 </section>;
}

function CompanyRule({company}:{company:{id:string;name:string}}){
 const path=`records/ownership/company-rule/${company.id}`;
 const load=useCallback(()=>recordsRequest<CompanyOwnerRulePreview>(path),[path]);
 const {data,error:loadError}=useOperatorResource(path,load);
 const [applied,setApplied]=useState<CompanyOwnerRulePreview>(),[selected,setMode]=useState<CompanyOwnerMode>();
 const saved=applied??data,mode=selected??saved?.mode??'off';
 const [preview,setPreview]=useState<CompanyOwnerRulePreview>(),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 async function run(action:()=>Promise<void>){
  setBusy(true);
  setError('');
  setMessage('');
  try{await action();}catch(error){setError(error instanceof Error?error.message:'The rule request failed.');}
  finally{setBusy(false);}
 }
 async function apply(review:CompanyOwnerRulePreview){
  setPreview(undefined);
  const result=await recordsRequest<CompanyOwnerRulePreview>(path,'PUT',{mode,review:review.review});
  setApplied(result);
  setMessage('Assignment rule saved.');
 }
 return <>
  <h3>{saved?.companyName??company.name}</h3>
  {saved?<>
   <p className="settings-card__line">Current mode · {companyOwnerModeNames[saved.mode]}</p>
   <div className="settings-inline-form settings-inline-form--one">
    <label>Company-to-contact ownership
     <select value={mode} disabled={busy} onChange={event=>{setMode(event.target.value as CompanyOwnerMode);setPreview(undefined);setMessage('');}}>
      {companyOwnerModes.map(value=><option key={value} value={value}>{companyOwnerModeNames[value]}</option>)}
     </select>
    </label>
    <button type="button" className="orbit-button" disabled={busy||mode===saved.mode} onClick={()=>void run(async()=>setPreview(await recordsRequest<CompanyOwnerRulePreview>(`${path}/preview`,'POST',{mode})))}>Preview rule</button>
   </div>
   {preview&&<div aria-live="polite">
    <p>{preview.count===0?'No current contact owners will change.':`${preview.count} primary contact${preview.count===1?'':'s'} will be set to ${preview.ownerName??'Unassigned'}.`}</p>
    {preview.count>preview.contacts.length&&<p>Showing the first {preview.contacts.length} affected contacts.</p>}
    {preview.contacts.length>0&&<ul className="settings-rows">{preview.contacts.map(contact=><li key={contact.id}><div><strong>{contact.name}</strong><p>{contact.ownerName??'Unassigned'} → {preview.ownerName??'Unassigned'}</p></div></li>)}</ul>}
    <button type="button" className="orbit-button" onClick={()=>void run(()=>apply(preview))}>Apply rule</button>
   </div>}
  </>:loadError?<p role="alert">{loadError.message}</p>:<p role="status">Loading assignment rule…</p>}
  {error&&<p role="alert">{error}</p>}
  {message&&<p role="status">{message}</p>}
 </>;
}
