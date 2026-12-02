import {sha256,type ImportPlan,type D1Sql} from '../../../modules/import-kit/d1/index';
/** The uploaded bytes can expand beyond D1's single-value bound in a plan. Keep exact review bytes in bounded private chunks. */
export function reviewStatements(db:D1Database,id:string,actor:string,plan:ImportPlan,authority:D1Sql,fileDigest?:string,reusable?:D1Sql){
 const json=JSON.stringify(plan),chunks:string[]=[];
 for(let start=0;start<json.length;){let end=Math.min(start+300_000,json.length);if(end<json.length&&/[\uD800-\uDBFF]/.test(json[end-1]))end--;chunks.push(json.slice(start,end));start=end;}
 const deal=fileDigest&&plan.entries.find(entry=>entry.source.kind==='deal'&&!entry.rejection&&(entry.source.payload as any).data?.source_currency);
 const fileCurrency=deal?(deal.source.payload as any).data.source_currency:undefined;
 const manifest=JSON.stringify({chunks:chunks.length,sha256:sha256(json),fileDigest,fileCurrency,fileVersion:fileDigest?2:undefined}),fence=()=>db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'crm_review_authority',NULL WHERE NOT (${authority.sql})`).bind(...authority.params??[]);
 const insert=db.prepare(`INSERT INTO crm_import_reviews(id,actor_id,namespace,fingerprint,plan_json,created_at,hubspot_file)
  SELECT ?,?,?,?,?,?,? ${reusable?`WHERE NOT EXISTS(${reusable.sql})`:''}`)
  .bind(id,actor,plan.namespace,plan.fingerprint,manifest,new Date().toISOString(),fileDigest?1:0,...reusable?.params??[]);
 const chunk=(body:string,ordinal:number)=>db.prepare('INSERT INTO crm_import_review_chunks SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM crm_import_reviews WHERE id=?)').bind(id,ordinal,body,id);
 return [fence(),insert,...chunks.map(chunk),fence()];
}
export async function reviewPlan(db:D1Database,id:string,manifest:string){
 if(manifest==='null')return manifest;
 const expected=JSON.parse(manifest),chunks=(await db.prepare('SELECT ordinal,body FROM crm_import_review_chunks WHERE review_id=? ORDER BY ordinal').bind(id).all<{ordinal:number;body:string}>()).results;
 if(chunks.length!==expected.chunks||chunks.some((chunk,index)=>chunk.ordinal!==index))throw new Error('Saved review chunks are incomplete.');
 const body=chunks.map(chunk=>chunk.body).join('');if(sha256(body)!==expected.sha256)throw new Error('Saved review changed. Run a new dry run.');return body;
}
