import {createId} from '../../shared/ids';
import {audit,RecordError} from '../records/shared';

export const defaultClickDisclosure='The sender uses Orbit to record visits to links in this email. A visit may be automated.';
const ownerCondition="EXISTS(SELECT 1 FROM operators WHERE id=? AND setup_owner=1 AND status='active')";
const policyName='outreach_click_policy';
export interface ClickTrackingSettings {enabled:boolean;disclosure:string}
interface ClickTrackingPolicy extends ClickTrackingSettings {version:string}

export async function clickTrackingPolicy(db:D1Database):Promise<ClickTrackingPolicy>{
 const value=await db.prepare('SELECT value FROM runtime_controls WHERE name=?').bind(policyName).first<string>('value');
 if(value)return JSON.parse(value);
 // The audit travels with both archives. Restore its latest wording, while the
 // permission to collect remains local to the installation that granted it.
 const disclosure=await db.prepare(`SELECT json_extract(details_json,'$.disclosure') AS disclosure FROM audit_entries
  WHERE entity_type='workspace' AND entity_id='workspace' AND action='mail.click_tracking_changed'
  ORDER BY occurred_at DESC,id DESC LIMIT 1`).first<string>('disclosure');
 return {enabled:false,disclosure:disclosure??defaultClickDisclosure,version:''};
}

export async function clickTrackingSettings(db:D1Database,actor:string){
 const {enabled,disclosure}=await clickTrackingPolicy(db);
 const editable=Boolean(await db.prepare(`SELECT 1 WHERE ${ownerCondition}`).bind(actor).first());
 return {enabled,disclosure,editable};
}

export async function saveClickTrackingSettings(db:D1Database,actor:string,input:ClickTrackingSettings){
 const current=await clickTrackingPolicy(db);
 if(!await db.prepare(`SELECT 1 WHERE ${ownerCondition}`).bind(actor).first())throw new RecordError(403,'Only the installation owner can change click tracking settings.');
 if(current.enabled!==input.enabled||current.disclosure!==input.disclosure){
  const policy={...input,version:createId()};
  const lastChange=await db.prepare("SELECT MAX(occurred_at) AS at FROM audit_entries WHERE entity_type='workspace' AND entity_id='workspace' AND action='mail.click_tracking_changed'").first<string>('at');
  const at=new Date(Math.max(Date.now(),lastChange?Date.parse(lastChange)+1:0)).toISOString();
  try{await db.batch([
   db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'click_policy_changed',NULL WHERE NOT ${ownerCondition}
    OR COALESCE((SELECT json_extract(value,'$.version') FROM runtime_controls WHERE name=?),'')<>?`).bind(actor,policyName,current.version),
   db.prepare('INSERT INTO runtime_controls(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value').bind(policyName,JSON.stringify(policy)),
   audit(db,actor,'mail.click_tracking_changed','workspace','workspace',input,at),
  ]);}catch(error){if(/runtime_controls.value/.test(String(error)))throw new RecordError(409,'The owner or click tracking settings changed. Reload before saving.');throw error;}
 }
 return clickTrackingSettings(db,actor);
}

export const clickPolicyAllows=(version:string)=>`EXISTS(SELECT 1 FROM runtime_controls WHERE name='${policyName}' AND json_extract(value,'$.enabled')=1 AND json_extract(value,'$.version')=${version})`;
