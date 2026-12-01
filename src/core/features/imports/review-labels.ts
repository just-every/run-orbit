import type {ImportPlan,SourceRecord} from '../../../modules/import-kit/d1/index';
import {parseCsv} from '../../shared/csv';

/** Rejected rows retain only column positions. Read their labels from the private
 * original at review time, so erasure still withdraws the only personal copy. */
export function importReviewRows(plan:ImportPlan){
 const originals=new Map<string,string[][]>();
 return (source:SourceRecord)=>{
  const payload=source.payload as {data?:Record<string,string>;reviewColumns?:Record<string,number>};
  let data=payload.data;
  if(!data&&payload.reviewColumns){
   const artifact=plan.source.artifacts.find(artifact=>artifact.sha256===source.artifactHash&&artifact.name===source.location.artifact);
   if(artifact?.original?.status==='available'){
    let rows=originals.get(artifact.name);
    if(!rows){rows=parseCsv(Buffer.from(artifact.original.base64,'base64').toString('utf8').replace(/^\uFEFF/,''));originals.set(artifact.name,rows);}
    const values=rows[(source.location.row??0)-1]??[];
    data=Object.fromEntries(Object.entries(payload.reviewColumns).map(([field,column])=>[field,values[column]?.trim()??'']));
   }
  }
  const name=data?.title||data?.name||[data?.first_name,data?.last_name].filter(Boolean).join(' '),email=data?.email;
  const displayName=[name,email&&email!==name?email:undefined].filter(Boolean).join(' · ');
  const labels:Record<string,string>={company_ids:'Company in file',contact_ids:'Contacts in file',deal_ids:'Deals in file',amount:'Value',close_date:'Expected close',owner:'Owner in file',stage:'Stage in file'};
  const details=data?Object.fromEntries(Object.entries(data).filter(([field,value])=>value&&(field!=='id'||source.namespace.startsWith('orbit:salesforce:'))).map(([field,value])=>[field==='id'?'ID in Salesforce':labels[field]??field,value])):undefined;
  return {displayName:displayName||undefined,details};
 };
}
