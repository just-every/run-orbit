import {workspaceInstant} from '../formatters';
import {recordsRequest,type RecordKind} from '../records-api';
import type {FieldDefinition} from './custom-values';

type Operator={id:string;display_name:string;status:string;collaborator:number};
type CreateFields={fields:FieldDefinition[];operators:Operator[];timezone?:string};
const inputName=(field:FieldDefinition)=>`custom:${field.field_key}`;

export async function loadCreateFields(kind:RecordKind):Promise<CreateFields>{
 const {fields}=await recordsRequest<{fields:FieldDefinition[]}>(`settings/custom-fields?kind=${kind}`);
 const active=fields.filter(field=>!field.archived);
 if(!active.some(field=>['user','datetime'].includes(field.value_type)))return {fields:active,operators:[]};
 const {operators,workspace}=await recordsRequest<{operators:Operator[];workspace:{timezone:string}}>('settings');
 return {fields:active,operators:operators.filter(person=>person.status==='active'&&!person.collaborator),timezone:workspace.timezone};
}

export function createCustomValues(form:HTMLFormElement,{fields,timezone}:CreateFields){
 const data=new FormData(form);
 const values:Record<string,string|number|boolean>={};
 for(const field of fields){
  const raw=data.get(inputName(field));
  if(typeof raw!=='string'||raw==='')continue;
  switch(field.value_type){
   case 'boolean': values[field.field_key]=raw==='true'; break;
   case 'number': values[field.field_key]=Number(raw); break;
   case 'datetime': values[field.field_key]=workspaceInstant(raw,timezone); break;
   default: values[field.field_key]=raw;
  }
 }
 return values;
}

export function CreateCustomFields({fields,operators,timezone}:CreateFields){
 return fields.map(field=>{
  const timeHint=field.value_type==='datetime'?`custom-timezone-${field.field_key}`:undefined;
  const props={name:inputName(field),required:Boolean(field.required),'aria-label':field.label,'aria-describedby':timeHint};
  const options=field.value_type==='picklist'?(JSON.parse(field.options_json??'[]') as string[]).map(value=>({value,label:value}))
   :field.value_type==='boolean'?[{value:'true',label:'Yes'},{value:'false',label:'No'}]
   :field.value_type==='user'?operators.map(person=>({value:person.id,label:person.display_name})):null;
  const type=field.value_type==='datetime'?'datetime-local':field.value_type==='date'||field.value_type==='number'?field.value_type:'text';
  return <label key={field.field_key}>{field.label}{options
   ?<select {...props}><option value="">Not set</option>{options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>
   :<input {...props} type={type} step={type==='number'?'any':undefined} maxLength={type==='text'?500:undefined}/>}
   {timeHint?<small id={timeHint}>Workspace time ({timezone})</small>:null}</label>;
 });
}
