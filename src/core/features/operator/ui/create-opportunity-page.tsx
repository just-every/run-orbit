import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {Link,useNavigate,useSearch} from '@tanstack/react-router';
import {OperatorShell,OperatorState} from './operator-shell';
import {CompanySearch,ContactPicker} from './record-link-picker';
import {workbenchRequest,type Inventory} from './workbench-api';
import {recordsRequest} from './records-api';
import {useOperatorResource} from './use-operator-resource';
import {CreateFields,loadCreateFields,readCreateFields,type CreateFieldSettings} from './record/create-fields';
import './records.css';

export function CreateOpportunityPage() {
 const navigate=useNavigate(),load=useCallback(async()=>{
  const settings=recordsRequest<CreateFieldSettings>('settings');
  const [inventory,{operators},fieldInputs]=await Promise.all([workbenchRequest<Inventory>(''),settings,loadCreateFields('opportunity',settings)]);
  return {...inventory,owners:operators.filter(owner=>owner.status==='active'&&!owner.collaborator),fieldInputs};
 },[]),resource=useOperatorResource('create',load);
 const [values,setValues]=useState({companyName:'',companyId:'',contactName:'',email:'',title:'',value:'0',stageId:'',ownerId:''});
 const [contactIds,setContactIds]=useState<string[]>([]),[primaryContactId,setPrimaryContactId]=useState<string|null>(null);
 const [error,setError]=useState<string|null>(null),[saving,setSaving]=useState(false),disabled=!resource.data||saving;
 // Opened from a contact or a company (?contact=<id>, ?company=<id>), the form starts with it chosen.
 const start=useSearch({strict:false}) as {contact?:string;company?:string};
 useEffect(()=>{
  const data=resource.data;if(!data)return;
  const company=data.companies.find(item=>item.id===start.company),contact=data.contacts.find(item=>item.id===start.contact);
  if(company)setValues(current=>current.companyId?current:{...current,companyId:company.id,companyName:company.name});
  if(contact){setContactIds(current=>current.length?current:[contact.id]);setPrimaryContactId(current=>current??contact.id);}
 },[resource.data]);
 function field(name:'contactName'|'email'|'title'|'value',label:string,type='text') {
  const required=name==='contactName'?!contactIds.length||!!values.email.trim():name==='email'?!contactIds.length||!!values.contactName.trim():true;
  return <label>{label}<input disabled={disabled} required={required} type={type} maxLength={type==='text'?200:undefined} min={type==='number'?'0':undefined} max={type==='number'?'1000000000':undefined} step={type==='number'?'0.01':undefined} value={values[name]} onChange={event=>setValues({...values,[name]:event.target.value})}/></label>;
 }
 async function save(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();if(!resource.data||resource.error||saving)return;
  setSaving(true);setError(null);
  try {
   const {id}=await workbenchRequest<{id:string}>('/opportunities',{
    title:values.title,ownerId:values.ownerId||null,stageId:values.stageId||resource.data.stages[0]?.id,valueCents:Math.round(Number(values.value)*100),
    customFields:readCreateFields(event.currentTarget,resource.data.fieldInputs),
    ...(values.companyId?{companyId:values.companyId}:{companyName:values.companyName}),
    contactIds,...(primaryContactId?{primaryContactId}:{}),
    ...(values.contactName.trim()?{contactName:values.contactName}:{}),...(values.email.trim()?{email:values.email}:{})
   });
   await navigate({to:'/app/opportunities/$id',params:{id}});
  }catch(reason){setError((reason as Error).message);}finally{setSaving(false);}
 }
 return <OperatorShell title="Create opportunity" action={<Link className="operator-back-link" to="/app/opportunities">← Back to opportunities</Link>}>
  {resource.error?<OperatorState kind="error">{resource.error.message} <button type="button" onClick={resource.reload}>Retry</button></OperatorState>:null}
  <form onSubmit={save} className="workbench-create workbench-create--entry">
   <div className="workbench-create__fields">
    <section className="operator-surface workbench-form"><h2>Account</h2><CompanySearch name={values.companyName} companyId={values.companyId} disabled={disabled} onChange={(companyName,companyId)=>setValues({...values,companyName,companyId})}/></section>
    <section className="operator-surface workbench-form"><h2>Contacts</h2><ContactPicker contacts={resource.data?.contacts??[]} ids={contactIds} primaryId={primaryContactId} disabled={disabled} onChange={(ids,primary)=>{setContactIds(ids);setPrimaryContactId(primary);}}/><h3>New contact</h3>{field('contactName','Contact name')}{field('email','Contact email','email')}</section>
    <section className="operator-surface workbench-form"><h2>Opportunity details</h2>{field('title','Opportunity title')}{field('value','Estimated value in workspace currency','number')}{resource.data&&<CreateFields inputs={resource.data.fieldInputs}/>}</section>
    <section className="operator-surface workbench-form"><h2>Pipeline</h2><label>Pipeline stage<select disabled={disabled} required value={values.stageId||resource.data?.stages[0]?.id||''} onChange={event=>setValues({...values,stageId:event.target.value})}>{resource.data?.stages.map(stage=><option key={stage.id} value={stage.id}>{stage.pipelineName?`${stage.pipelineName} / `:''}{stage.name}</option>)}</select></label><label>Owner<select aria-label="Owner" disabled={disabled} value={values.ownerId} onChange={event=>setValues({...values,ownerId:event.target.value})}><option value="">Unassigned</option>{resource.data?.owners.map(owner=><option key={owner.id} value={owner.id}>{owner.display_name}</option>)}</select></label></section>
   </div>
   <div className="operator-surface workbench-actions"><Link to="/app/opportunities">Cancel</Link>{error?<OperatorState kind="error">{error}</OperatorState>:null}<button className="operator-button" disabled={disabled}>{saving?'Saving…':'Save opportunity'}</button></div>
  </form>
 </OperatorShell>;
}
