import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {Link,useNavigate,useSearch} from '@tanstack/react-router';
import {OperatorShell,OperatorState} from './operator-shell';
import {CompanySearch,ContactPicker} from './record-link-picker';
import {workbenchRequest,type Inventory} from './workbench-api';
import {recordsRequest} from './records-api';
import {useOperatorResource} from './use-operator-resource';
import {AddPeopleList} from './add-people-list';
import './records.css';

export function CreateOpportunityPage() {
 const navigate=useNavigate(),load=useCallback(async()=>{
  const [inventory,{operators}]=await Promise.all([workbenchRequest<Inventory>(''),recordsRequest<{operators:{id:string;display_name:string;status:string;collaborator:number}[]}>('settings')]);
  return {...inventory,owners:operators.filter(owner=>owner.status==='active'&&!owner.collaborator)};
 },[]),resource=useOperatorResource('create',load);
 const [values,setValues]=useState({companyName:'',companyId:'',contactName:'',email:'',title:'',value:'0',stageId:'',ownerId:''});
 const [contactIds,setContactIds]=useState<string[]>([]),[primaryContactId,setPrimaryContactId]=useState<string|null>(null);
 const [error,setError]=useState<string|null>(null),[saving,setSaving]=useState(false),disabled=!resource.data||saving;
 // Opened from a contact or a company (?contact=<id>, ?company=<id>), the form starts with it chosen.
 const start=useSearch({strict:false}) as {contact?:string;company?:string;list?:string|number|boolean};
 // ?list=1 adds several people from a pasted or uploaded list instead of one.
 const listMode=Boolean(start.list)&&!start.contact&&!start.company;
 useEffect(()=>{
  const data=resource.data;if(!data)return;
  const company=data.companies.find(item=>item.id===start.company),contact=data.contacts.find(item=>item.id===start.contact);
  if(company)setValues(current=>current.companyId?current:{...current,companyId:company.id,companyName:company.name});
  if(contact){setContactIds(current=>current.length?current:[contact.id]);setPrimaryContactId(current=>current??contact.id);}
 },[resource.data]);
 // A deal left untitled takes the name of the person it is about, else of the company.
 const fallbackTitle=values.contactName.trim()||resource.data?.contacts.find(item=>item.id===(primaryContactId??contactIds[0]))?.name?.trim()||values.companyName.trim();
 function field(name:'contactName'|'email'|'title'|'value',label:string,type='text') {
  const required=name==='contactName'?!contactIds.length||!!values.email.trim():name==='email'?!contactIds.length||!!values.contactName.trim():name==='title'?!fallbackTitle:true;
  return <label>{label}<input disabled={disabled} placeholder={name==='title'&&fallbackTitle?fallbackTitle:undefined} required={required} type={type} maxLength={type==='text'?200:undefined} min={type==='number'?'0':undefined} max={type==='number'?'1000000000':undefined} step={type==='number'?'0.01':undefined} value={values[name]} onChange={event=>setValues({...values,[name]:event.target.value})}/></label>;
 }
 async function save(event:FormEvent) {
  event.preventDefault();setSaving(true);setError(null);
  try {
   const {id}=await workbenchRequest<{id:string}>('/opportunities',{
    title:values.title.trim()||fallbackTitle,ownerId:values.ownerId||null,stageId:values.stageId||resource.data?.stages[0]?.id,valueCents:Math.round(Number(values.value)*100),
    ...(values.companyId?{companyId:values.companyId}:{companyName:values.companyName}),
    contactIds,...(primaryContactId?{primaryContactId}:{}),
    ...(values.contactName.trim()?{contactName:values.contactName}:{}),...(values.email.trim()?{email:values.email}:{})
   });
   await navigate({to:'/app/opportunities/$id',params:{id}});
  }catch(reason){setError((reason as Error).message);}finally{setSaving(false);}
 }
 return <OperatorShell title={listMode?"Add people from a list":"Create opportunity"} action={<Link className="operator-back-link" to="/app/opportunities">← Back to opportunities</Link>}>
  {resource.error?<OperatorState kind="error">{resource.error.message}</OperatorState>:null}
  {start.contact||start.company?null:<p className="workbench-modes">{listMode?<><Link to="/app/opportunities/new">One person</Link> · <strong>A list of people</strong></>:<><strong>One person</strong> · <Link to="/app/opportunities/new" search={{list:1}}>A list of people</Link></>}</p>}
  {listMode?(resource.data?<AddPeopleList stages={resource.data.stages} owners={resource.data.owners}/>:null):<form onSubmit={save} className="workbench-create workbench-create--entry">
   <div className="workbench-create__fields">
    <section className="operator-surface workbench-form"><h2>Account</h2><CompanySearch name={values.companyName} companyId={values.companyId} disabled={disabled} onChange={(companyName,companyId)=>setValues({...values,companyName,companyId})}/></section>
    <section className="operator-surface workbench-form"><h2>Contacts</h2><ContactPicker contacts={resource.data?.contacts??[]} ids={contactIds} primaryId={primaryContactId} disabled={disabled} onChange={(ids,primary)=>{setContactIds(ids);setPrimaryContactId(primary);}}/><h3>New contact</h3>{field('contactName','Contact name')}{field('email','Contact email','email')}</section>
    <section className="operator-surface workbench-form"><h2>Opportunity details</h2>{field('title','Opportunity title')}{field('value','Estimated value in workspace currency','number')}</section>
    <section className="operator-surface workbench-form"><h2>Pipeline</h2><label>Pipeline stage<select disabled={disabled} required value={values.stageId||resource.data?.stages[0]?.id||''} onChange={event=>setValues({...values,stageId:event.target.value})}>{resource.data?.stages.map(stage=><option key={stage.id} value={stage.id}>{stage.pipelineName?`${stage.pipelineName} / `:''}{stage.name}</option>)}</select></label><label>Owner<select aria-label="Owner" disabled={disabled} value={values.ownerId} onChange={event=>setValues({...values,ownerId:event.target.value})}><option value="">Unassigned</option>{resource.data?.owners.map(owner=><option key={owner.id} value={owner.id}>{owner.display_name}</option>)}</select></label></section>
   </div>
   <div className="operator-surface workbench-actions"><Link to="/app/opportunities">Cancel</Link>{error?<OperatorState kind="error">{error}</OperatorState>:null}<button className="operator-button" disabled={disabled}>{saving?'Saving…':'Save opportunity'}</button></div>
  </form>}
 </OperatorShell>;
}
