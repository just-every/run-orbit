import {workspaceInstant} from '../formatters';
import {recordsRequest,type RecordKind} from '../records-api';
import type {FieldDefinition} from './custom-values';

type Operator={id:string;display_name:string;status:string;collaborator:number};
export type CreateFieldSettings={operators:Operator[];workspace:{timezone:string}};
type FieldInputs={fields:FieldDefinition[];operators:Operator[];timezone?:string};

export async function loadCreateFields(kind:RecordKind,settings?:Promise<CreateFieldSettings>):Promise<FieldInputs>{
 const {fields}=await recordsRequest<{fields:FieldDefinition[]}>(`settings/custom-fields?kind=${kind}`);
 const active=fields.filter(field=>!field.archived);
 if(!active.some(field=>field.value_type==='user'||field.value_type==='datetime'))return {fields:active,operators:[]};
 const {operators,workspace}=await (settings??recordsRequest<CreateFieldSettings>('settings'));
 return {fields:active,operators:operators.filter(person=>person.status==='active'&&!person.collaborator),timezone:workspace.timezone};
}

function fieldInput(field:FieldDefinition,operators:Operator[]){
 const attributes={name:`custom:${field.field_key}`,required:!!field.required,'aria-label':field.label};
 switch(field.value_type){
  case 'picklist':
   return <select {...attributes}><option value="">Choose an option</option>{(JSON.parse(field.options_json??'[]') as string[]).map(value=><option key={value}>{value}</option>)}</select>;
  case 'boolean':
   return <select {...attributes}><option value="">Not set</option><option value="true">Yes</option><option value="false">No</option></select>;
  case 'user':
   return <select {...attributes}><option value="">Unassigned</option>{operators.map(person=><option key={person.id} value={person.id}>{person.display_name}</option>)}</select>;
  case 'number':
   return <input {...attributes} type="number" step="any"/>;
  case 'date':
   return <input {...attributes} type="date"/>;
  case 'datetime':
   return <input {...attributes} type="datetime-local"/>;
  default:
   return <input {...attributes} maxLength={500}/>;
 }
}

export function CreateFields({inputs}:{inputs:FieldInputs}){
 return <>{inputs.fields.map(field=><label key={field.field_key}>{field.label}{fieldInput(field,inputs.operators)}</label>)}</>;
}

export function readCreateFields(form:HTMLFormElement,inputs:FieldInputs){
 const values=new FormData(form);
 const custom:Record<string,string|number|boolean>={};
 for(const field of inputs.fields){
  const value=values.get(`custom:${field.field_key}`);
  if(typeof value!=='string'||!value)continue;
  switch(field.value_type){
   case 'number': custom[field.field_key]=Number(value);break;
   case 'boolean': custom[field.field_key]=value==='true';break;
   case 'datetime': custom[field.field_key]=workspaceInstant(value,inputs.timezone);break;
   default: custom[field.field_key]=value;
  }
 }
 return custom;
}
