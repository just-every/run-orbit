import {createId} from '../../shared/ids';
import {RecordError,audit} from '../records/shared';
import {ownershipFence,requireOwnershipOperator} from './authority';
import {reconcileLegacyOwnership} from './legacy';
import type {CompanyOwnerMode,CompanyOwnerRulePreview} from './company-rule-types';

/** A caller that writes a contact and its reviewed assignment in one transaction
 * reconciles the rule after both writes, so intermediate owners never win. */
export function deferCompanyContactOwner(db:D1Database,contactId:string,primaryAssociationChanged:boolean){
 const key=`company_contact_owner:${contactId}`;
 return {
  begin:db.prepare("INSERT INTO runtime_controls(name,value) VALUES(?,'deferred')").bind(key),
  finish:[
   db.prepare('DELETE FROM runtime_controls WHERE name=?').bind(key),
   db.prepare(`INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes
    WHERE company_id=(SELECT company_id FROM contacts WHERE id=?) AND contact_id=? AND (mode='sync' OR ?=1)`).bind(contactId,contactId,primaryAssociationChanged?1:0),
  ],
 };
}

const previewLimit=20;
const previewSql=`WITH company AS (
 SELECT c.id,c.name,COALESCE(r.mode,'off') AS mode,owner.id AS owner_id,owner.display_name AS owner_name,
  clock.revision AS review_revision,? AS proposed
 FROM companies c LEFT JOIN company_contact_owner_rules r ON r.company_id=c.id
 LEFT JOIN company_contact_owner_review_clocks clock ON clock.company_id=c.id
 LEFT JOIN record_ownership co ON co.record_type='company' AND co.record_id=c.id
 LEFT JOIN operators owner ON owner.id=co.owner_id AND owner.status='active'
 WHERE c.id=?
), changes AS (
 SELECT c.id,COALESCE(NULLIF(c.name,''),c.email,'Unnamed contact') AS name,x.owner_id,
  previous.display_name AS ownerName,COALESCE(x.revision,0) AS revision
 FROM company co JOIN contacts c ON c.company_id=co.id
 LEFT JOIN record_ownership x ON x.record_type='contact' AND x.record_id=c.id
 LEFT JOIN operators previous ON previous.id=x.owner_id
 WHERE x.owner_id IS NOT co.owner_id AND (co.proposed='sync' OR (co.proposed='fill' AND x.owner_id IS NULL))
), preview AS (
 SELECT id,name,mode,proposed,owner_name,(SELECT count(*) FROM changes) AS count,
  (SELECT json_group_array(json_object('id',id,'name',name,'ownerName',ownerName,'ownerId',owner_id,'revision',revision))
   FROM (SELECT * FROM changes ORDER BY name,id LIMIT ${previewLimit})) AS contacts,
  owner_id,review_revision
 FROM company
)`;
const reviewSql="json_array(id,name,mode,proposed,owner_id,owner_name,count,json(contacts),review_revision)";
type PreviewRow={name:string;mode:CompanyOwnerMode;owner_name:string|null;count:number;contacts:string;review:string};

export class CompanyContactOwnerRules {
 constructor(private readonly db:D1Database){}

 async preview(companyId:string,mode:CompanyOwnerMode,actor:string):Promise<CompanyOwnerRulePreview>{
  await requireOwnershipOperator(this.db,actor);
  await reconcileLegacyOwnership(this.db);
  return this.read(companyId,mode);
 }

 private async read(companyId:string,mode:CompanyOwnerMode):Promise<CompanyOwnerRulePreview>{
  const row=await this.db.prepare(`${previewSql} SELECT *,${reviewSql} AS review FROM preview`)
   .bind(mode,companyId).first<PreviewRow>();
  if(!row)throw new RecordError(404,'Company not found.');
  const contacts=(JSON.parse(row.contacts) as CompanyOwnerRulePreview['contacts']).map(({id,name,ownerName})=>({id,name,ownerName}));
  return {mode:row.mode,companyName:row.name,ownerName:row.owner_name,count:row.count,contacts,review:row.review};
 }

 async apply(companyId:string,mode:CompanyOwnerMode,review:string,actor:string){
  await requireOwnershipOperator(this.db,actor);
  const guard=createId();
  try{
   await this.db.batch([
    ...ownershipFence(this.db,actor),
    this.db.prepare(`${previewSql} INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(
     SELECT 1 FROM preview WHERE ${reviewSql}=?
    ) THEN 1 ELSE 0 END)`).bind(mode,companyId,guard,review),
    this.db.prepare(`INSERT INTO company_contact_owner_rules VALUES(?,?)
     ON CONFLICT(company_id) DO UPDATE SET mode=excluded.mode WHERE mode<>excluded.mode`).bind(companyId,mode),
    audit(this.db,actor,'ownership.company_rule.saved','company',companyId,{mode}),
    this.db.prepare('DELETE FROM access_write_guards WHERE id=?').bind(guard),
   ]);
  }catch(error){
   if(/access_write_guards|CHECK constraint failed: allowed\s*=\s*1/.test(String(error)))throw new RecordError(409,'The company or its contacts changed. Preview the rule again.');
   throw error;
  }
  return this.read(companyId,'off');
 }

 async status(companyId:string,actor:string){
  await requireOwnershipOperator(this.db,actor);
  await reconcileLegacyOwnership(this.db);
  return this.read(companyId,'off');
 }
}
