import {AccessError} from '../../access/errors';
import {AccessService} from '../../access/service';
import {nativeFullPredicate} from '../../delegation/authority';
import type {AuthenticatedOperator} from '../../identity';
import {RecordError} from '../../records/shared';
import {ApiCredentials} from '../credentials';
import {createId} from '../../../shared/ids';

export const stageFields=['previousStageId','stageId'] as const;
export type StageField=typeof stageFields[number];

export type Subscription={
 id:string; installation_id:string; administrator_id:string; company_id:string;
 endpoint:string; fields_json:string; secret_ciphertext:string|null;
 state:'unverified'|'active'|'disabled'; revision:number; created_at:string;
};

export const maintenanceClear="NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))";
const currentAdministrator=`EXISTS(
 SELECT 1 FROM operators o
 JOIN access_legacy_mapping w ON w.singleton=1
 JOIN access_memberships m ON m.workspace_id=w.workspace_id AND m.operator_id=o.id AND m.status='active'
 WHERE o.id=s.administrator_id AND o.setup_owner=1 AND ${nativeFullPredicate}
)`;
export const currentSubscription=`${maintenanceClear} AND ${currentAdministrator}
 AND EXISTS(SELECT 1 FROM delegation_installation i WHERE i.id=s.installation_id)`;

export class WebhookRepository {
 constructor(readonly db:D1Database){}

 async authorize(actor:AuthenticatedOperator){
  await new ApiCredentials(this.db).requireAdministrator(actor.operatorId);
  const access=new AccessService(this.db);
  try{return access.fence(await access.authorizeLegacy(actor,createId(),'legacy.write')).map(statement=>this.db.prepare(statement.sql).bind(...statement.bindings));}
  catch(error){if(error instanceof AccessError)throw new RecordError(403,error.message);throw error;}
 }

 // Recheck native session and administrator authority in the same batch as the write.
 async administer(actor:AuthenticatedOperator,statements:D1PreparedStatement[]){
  const fences=await this.authorize(actor),guard=createId();
  try{return (await this.db.batch([...fences,
   this.db.prepare(`INSERT INTO access_write_guards VALUES(?,CASE WHEN
    EXISTS(SELECT 1 FROM operators o WHERE o.id=? AND o.setup_owner=1 AND ${nativeFullPredicate}) AND ${maintenanceClear} THEN 1 ELSE 0 END)`).bind(guard,actor.operatorId),
   ...statements,this.db.prepare('DELETE FROM access_write_guards WHERE id=?').bind(guard),
  ])).slice(fences.length+1,-1);}
  catch(error){
   if(/access_write_guards|allowed=1/.test(String(error)))throw new RecordError(403,'Administrator access changed. Sign in again.');
   throw error;
  }
 }

 async subscriptions(){
  const rows=await this.db.prepare(`SELECT s.id,s.endpoint,s.company_id,s.fields_json,s.state,s.created_at,c.name AS company,
   CASE WHEN ${currentSubscription} THEN 1 ELSE 0 END AS authorized
   FROM deal_webhook_subscriptions s JOIN companies c ON c.id=s.company_id
   WHERE s.installation_id IN(SELECT id FROM delegation_installation) ORDER BY s.created_at DESC,s.id DESC`).all<Pick<Subscription,'id'|'endpoint'|'company_id'|'fields_json'|'state'|'created_at'>&{company:string;authorized:number}>();
  return rows.results.map(row=>({
   id:row.id,endpoint:row.endpoint,companyId:row.company_id,company:row.company,
   fields:JSON.parse(row.fields_json) as StageField[],state:row.state,authorized:Boolean(row.authorized),
  }));
 }

 async history(id:string,before?:string){
  const rows=await this.db.prepare(`SELECT d.event_id AS eventId,d.state,d.total_attempts AS attempts,d.last_attempt_at AS lastAttemptAt,d.failure
   FROM deal_webhook_deliveries d JOIN deal_webhook_subscriptions s ON s.id=d.subscription_id
   WHERE s.installation_id IN(SELECT id FROM delegation_installation) AND s.id=? AND (? IS NULL OR d.event_id<?)
   ORDER BY d.event_id DESC LIMIT 21`).bind(id,before??null,before??null).all<{eventId:string;state:'pending'|'sending'|'delivered'|'failed';attempts:number;lastAttemptAt:string|null;failure:string|null}>();
  const deliveries=rows.results.slice(0,20);
  return {deliveries,nextCursor:rows.results.length>20?deliveries[19].eventId:null};
 }

 async register(actor:AuthenticatedOperator,companyId:string,endpoint:string,fields:StageField[],secret:string,now:string){
  const id=createId();
  const [created]=await this.administer(actor,[this.db.prepare(`
   INSERT INTO deal_webhook_subscriptions(id,installation_id,administrator_id,company_id,endpoint,fields_json,secret_ciphertext,state,created_at)
   SELECT ?,i.id,?,?,?, ?,?,'unverified',? FROM delegation_installation i
   WHERE EXISTS(SELECT 1 FROM companies WHERE id=?)
   AND (SELECT count(*) FROM deal_webhook_subscriptions s WHERE s.installation_id=i.id AND s.state<>'disabled')<20
   RETURNING id`).bind(id,actor.operatorId,companyId,endpoint,JSON.stringify(fields),secret,now,companyId)]);
  if(!created.results.length)throw new RecordError(409,'Choose an existing company and keep at most 20 registered endpoints.');
  return id;
 }

 async startChallenge(actor:AuthenticatedOperator,id:string,now:string,cooldown:string){
  const [result]=await this.administer(actor,[this.db.prepare(`UPDATE deal_webhook_subscriptions AS s SET challenge_after=?
   WHERE s.id=? AND s.administrator_id=? AND s.state='unverified' AND s.challenge_after<=? AND ${currentSubscription}
   RETURNING *`).bind(cooldown,id,actor.operatorId,now)]);
  const row=result.results[0] as Subscription|undefined;
  if(!row)throw new RecordError(409,'Verification is unavailable. Check current access or wait 15 seconds before trying again.');
  return row;
 }

 async assertChallenge(actor:AuthenticatedOperator,row:Subscription){
  const [result]=await this.administer(actor,[this.db.prepare(`SELECT s.id FROM deal_webhook_subscriptions s
   WHERE s.id=? AND s.administrator_id=? AND s.state='unverified' AND s.revision=? AND ${currentSubscription}`).bind(row.id,actor.operatorId,row.revision)]);
  if(!result.results.length)throw new RecordError(409,'The subscription changed before verification.');
 }

 async confirmChallenge(actor:AuthenticatedOperator,row:Subscription){
  const [result]=await this.administer(actor,[this.db.prepare(`UPDATE deal_webhook_subscriptions AS s SET state='active',revision=revision+1
   WHERE s.id=? AND s.administrator_id=? AND s.state='unverified' AND s.revision=? AND ${currentSubscription} RETURNING id`).bind(row.id,actor.operatorId,row.revision)]);
  if(!result.results.length)throw new RecordError(409,'The subscription changed before verification completed.');
 }

 async rotate(actor:AuthenticatedOperator,id:string,ciphertext:string){
  const [result]=await this.administer(actor,[this.db.prepare(`UPDATE deal_webhook_subscriptions AS s SET secret_ciphertext=?,revision=revision+1,challenge_after=''
   WHERE s.id=? AND s.administrator_id=? AND s.state<>'disabled' AND ${currentSubscription} RETURNING id`).bind(ciphertext,id,actor.operatorId)]);
  if(!result.results.length)throw new RecordError(409,'Only the current subscription administrator can rotate its signing secret.');
 }

 async disable(actor:AuthenticatedOperator,id:string){
  const db=this.db;
  await this.administer(actor,[
   db.prepare(`UPDATE deal_webhook_subscriptions SET state='disabled',secret_ciphertext=NULL,revision=revision+1
    WHERE id=? AND installation_id IN(SELECT id FROM delegation_installation) AND state<>'disabled'`).bind(id),
   db.prepare(`UPDATE deal_webhook_deliveries SET state='failed',lease_id=NULL,failure='Subscription disabled.'
    WHERE subscription_id=? AND state IN('pending','sending') AND EXISTS(SELECT 1 FROM deal_webhook_subscriptions
    WHERE id=? AND state='disabled' AND installation_id IN(SELECT id FROM delegation_installation))`).bind(id,id),
  ]);
 }

 replayAudit(actor:AuthenticatedOperator,subscriptionId:string,eventId:string,lease:string){
  return this.db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
   SELECT ?,?,'api.webhook_replayed','deal_webhook_subscription',subscription_id,json_object('eventId',event_id),?
   FROM deal_webhook_deliveries WHERE subscription_id=? AND event_id=? AND lease_id=?`)
   .bind(createId(),actor.operatorId,new Date().toISOString(),subscriptionId,eventId,lease);
 }
}
