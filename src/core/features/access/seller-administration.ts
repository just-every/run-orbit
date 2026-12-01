import type {ActorContext,SqlStatement} from '../../shared/expansion-contracts';
import {check,deny} from './errors';
import {ScopedMutations} from './mutations';
import {assignedSeller,fullTeammate} from './seller-policy';

const owner = "EXISTS(SELECT 1 FROM operators WHERE id=? AND setup_owner=1 AND status='active')";
const teammate = `SELECT 1 FROM access_memberships m JOIN operators o ON o.id=m.operator_id
  WHERE m.workspace_id=? AND m.operator_id=? AND m.status='active' AND o.status='active' AND o.setup_owner=0
  AND NOT EXISTS(SELECT 1 FROM access_collaborators x WHERE x.operator_id=o.id)`;

export class SellerAdministration extends ScopedMutations {
  async requireOwner(c:ActorContext) {
    if(c.principal.kind!=='operator')deny();
    const actor=c.principal.operatorId;
    if(!await this.db.prepare(`SELECT 1 WHERE ${owner}`).bind(actor).first())deny('Only the installation owner manages seller access.');
    this.access.addDependencyFences(c,this.guard(owner,[actor]),'seller-administration');
  }

  private guard(condition:string, bindings:string[]):SqlStatement[] {
    const id=crypto.randomUUID();
    return [
      {sql:`INSERT INTO access_write_guards VALUES(?,CASE WHEN ${condition} THEN 1 ELSE 0 END)`,bindings:[id,...bindings]},
      {sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[id]},
    ];
  }

  async list(c:ActorContext) {
    await this.requireOwner(c);
    const shares=await this.read<{id:string;subject_id:string;resource_id:string;title:string;purpose:string}>(c,`
      SELECT g.id,g.subject_id,g.resource_id,o.title,g.purpose
      FROM access_grants g JOIN opportunities o ON o.id=g.resource_id
      JOIN access_memberships m ON m.operator_id=g.subject_id AND m.workspace_id=g.workspace_id
      WHERE g.workspace_id=? AND g.tenant_id=? AND g.resource_type='opportunity' AND g.revoked_at IS NULL
        AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        AND m.role=? AND m.status='active'
      ORDER BY o.title,o.id,g.id`,[c.workspaceId,c.tenantId,assignedSeller]);
    const profiles=await this.read<{operator_id:string}>(c,"SELECT operator_id FROM access_memberships WHERE workspace_id=? AND status='active' AND role=?",[c.workspaceId,assignedSeller]);
    return {shares:shares.results,sellerIds:profiles.results.map(profile=>profile.operator_id)};
  }

  async setProfile(c:ActorContext,id:string,role:typeof assignedSeller|typeof fullTeammate) {
    await this.requireOwner(c);
    const target=[c.workspaceId,id];
    check(await this.db.prepare(teammate).bind(...target).first(),'Choose an active teammate other than the installation owner.');
    const current=await this.db.prepare('SELECT role FROM access_memberships WHERE workspace_id=? AND operator_id=?').bind(...target).first<{role:string}>();
    if(current?.role===role)return;
    const now=new Date().toISOString();
    await this.commit(c,[
      ...this.guard(`EXISTS(${teammate})`,target),
      {sql:'UPDATE access_memberships SET role=? WHERE workspace_id=? AND operator_id=?',bindings:[role,...target]},
      {sql:'UPDATE access_grants SET revoked_at=? WHERE workspace_id=? AND subject_id=? AND revoked_at IS NULL',bindings:[now,...target]},
      {sql:'UPDATE delegation_grants SET revoked_at=? WHERE principal_id=? AND revoked_at IS NULL',bindings:[now,id]},
      {sql:'UPDATE api_credentials SET revoked_at=? WHERE principal_id=? AND revoked_at IS NULL',bindings:[now,id]},
      ...this.event(c,'access.seller.profile.changed',{...c,type:'membership',id},c.policyEpoch+1,{role}),
    ]);
  }

  async share(c:ActorContext,input:{operatorId:string;dealId:string;purpose:string}) {
    await this.requireOwner(c);
    const subject=[c.workspaceId,input.operatorId,assignedSeller];
    const record=[c.workspaceId,c.tenantId,input.dealId];
    const activeSeller=`${teammate} AND m.role=?`;
    const deal="SELECT 1 FROM graph_records WHERE workspace_id=? AND tenant_id=? AND kind='opportunity' AND id=? AND retired_into_id IS NULL";
    check(await this.db.prepare(activeSeller).bind(...subject).first(),'Choose an active assigned-only seller.');
    check(await this.db.prepare(deal).bind(...record).first(),'Choose an available deal.');
    check(input.purpose.trim(),'Enter a reason for sharing.');
    const existing=await this.db.prepare(`SELECT id FROM access_grants WHERE workspace_id=? AND tenant_id=? AND resource_id=?
      AND resource_type='opportunity' AND subject_id=? AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`).bind(...record,input.operatorId).first<{id:string}>();
    if(existing)return existing;
    const id=crypto.randomUUID();
    await this.commit(c,[
      ...this.guard(`EXISTS(${activeSeller}) AND EXISTS(${deal})`,[...subject,...record]),
      {sql:`INSERT INTO access_grants VALUES(?,?,?,'operator',?,'opportunity',?,'["graph.read","graph.update"]','["*"]',?,NULL,NULL,?)`,
        bindings:[id,c.tenantId,c.workspaceId,input.operatorId,input.dealId,input.purpose.trim(),new Date().toISOString()]},
      ...this.event(c,'access.seller.deal.shared',{...c,type:'grant',id},c.policyEpoch+1,{operatorId:input.operatorId,dealId:input.dealId}),
    ]);
    return {id};
  }

  async revoke(c:ActorContext,id:string) {
    await this.requireOwner(c);
    const share=`SELECT 1 FROM access_grants g JOIN access_memberships m
      ON m.workspace_id=g.workspace_id AND m.operator_id=g.subject_id
      WHERE g.workspace_id=? AND g.tenant_id=? AND g.id=? AND g.resource_type='opportunity' AND m.role=?`;
    const scope=[c.workspaceId,c.tenantId,id,assignedSeller];
    check(await this.db.prepare(share).bind(...scope).first(),'Choose a seller deal share.');
    await this.commit(c,[
      ...this.guard(`EXISTS(${share})`,scope),
      {sql:'UPDATE access_grants SET revoked_at=? WHERE id=? AND revoked_at IS NULL',bindings:[new Date().toISOString(),id]},
      ...this.event(c,'access.seller.deal.revoked',{...c,type:'grant',id},c.policyEpoch+1,{}),
    ]);
  }
}
