import {FilterButton,FilterChips,FilterPanel,useFilterPanel,type FilterField} from './filter-panel';
import {recordStateLabel} from './record-presentation';
import {useHydrated} from './use-hydrated';
import type {RecordKind} from './records-api';
import {pluralName} from './records-query';

type Filters=Record<string,string>;
const names:Record<string,string>={pipeline_id:'Pipeline',lifecycle:'Status',band:'Priority',queue_state:'Queue',stage_id:'Stage',owner_id:'Owner'};
export function RecordsFilters({query,onQuery,filters,onFilters,settings,kind,ownerViews,groupBy,onGroupBy}:{query:string;onQuery:(query:string)=>void;filters:Filters;onFilters:(filters:Filters)=>void;settings:any;kind:RecordKind;ownerViews:boolean;groupBy?:'owner';onGroupBy:(groupBy:'owner'|undefined)=>void}){
 const panel=useFilterPanel(),hydrated=useHydrated();
 const opportunities=kind==='opportunity';
 const options:Record<string,{id:string;name:string}[]>={
  pipeline_id:settings?.pipelines??[],
  lifecycle:['open','won','lost'].map(value=>({id:value,name:recordStateLabel(value)})),
  band:['low','medium','high'].map(value=>({id:value,name:recordStateLabel(value)})),
  queue_state:['now','next','none'].map(value=>({id:value,name:recordStateLabel(value)})),
  stage_id:settings?.stages.filter((stage:any)=>!filters.pipeline_id||stage.pipeline_id===filters.pipeline_id)??[],
  owner_id:[{id:'unassigned',name:'Unassigned'},...(settings?.operators??[]).filter((operator:any)=>operator.status==='active').map((operator:any)=>({id:operator.id,name:operator.display_name}))]
 };
 const fields:FilterField[]=Object.entries(names).map(([field,name])=>({field,name,all:field==='pipeline_id'?'All pipelines':'All',options:options[field]!}));
 function change(field:string,value:string){onFilters({...filters,[field]:value,...(field==='pipeline_id'?{stage_id:''}:{})});}
 const applied=Object.values(filters).filter(Boolean).length;
 return <section className="records-search" aria-label="Search and filters">
  <div className="records-search__bar"><label>Search records and timeline<input readOnly={!hydrated} value={query} onChange={event=>onQuery(event.target.value)} type="search"/></label>
   {ownerViews?<div className="records-owner-controls">
    <label>Owner<select disabled={!hydrated} value={filters.owner_id??''} onChange={event=>change('owner_id',event.target.value)}>
     <option value="my">My {pluralName[kind].toLowerCase()}</option><option value="">All</option>
     {options.owner_id.map(owner=><option key={owner.id} value={owner.id}>{owner.name}</option>)}
     {filters.owner_id&&filters.owner_id!=='my'&&!options.owner_id.some(owner=>owner.id===filters.owner_id)?<option value={filters.owner_id}>Selected owner</option>:null}
    </select></label>
    <label>Group by<select disabled={!hydrated} value={groupBy??''} onChange={event=>onGroupBy(event.target.value==='owner'?'owner':undefined)}><option value="">None</option><option value="owner">Owner</option></select></label>
   </div>:null}
   {settings&&opportunities?<FilterButton panel={panel} applied={applied}/>:null}
   {settings&&opportunities?<FilterChips fields={fields} values={filters} onChange={change} valueName={recordStateLabel}/>:null}
  </div>
  {settings&&opportunities?<FilterPanel panel={panel} fields={fields} values={filters} onChange={change}/>:null}
 </section>;
}
