import {Hono} from 'hono';
import {z} from 'zod';
import type {AppEnvironment} from '../../shared/expansion-contracts';
import {AccessService} from './service';
import {AccessAdministration} from './administration';
import {domainEventStatements} from '../effects/event-statements';
import {roles} from './policy';
import {isFullOperator} from './identity-class';
import {appAccess} from './collaborator-home';
import {SellerAdministration} from './seller-administration';
import {assignedSeller,fullTeammate,isAssignedSeller} from './seller-policy';
export function createAccessRoutes(db:D1Database){const app=new Hono<AppEnvironment>(),access=new AccessService(db),admin=new AccessAdministration(db,access,domainEventStatements);
 const sellers=new SellerAdministration(db,access,domainEventStatements);
 const operatorId=z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
 app.get('/class',async c=>{const id=c.get('operator').operatorId;return c.json({access_class:await isAssignedSeller(db,id)?assignedSeller:await isFullOperator(db,id)?'native_full':'collaborator'});});
 // The pages this person may open: the owner's pages (workspace) and Reports. /class keeps its prior answer.
 app.get('/pages',async c=>{const access=await appAccess(db,c.get('operator').operatorId);return c.json({access_class:access.full?'native_full':access.assignedDeals?assignedSeller:'collaborator',workspace:access.workspace,reports:access.reports});});
 app.get('/workspaces',async c=>c.json(await access.listWorkspaces(c.get('operator'))));
 app.post('/invitations/accept',async c=>{const input=z.object({token:z.string().min(1).max(200)}).strict().parse(await c.req.json());return c.json(await admin.accept(c.get('operator'),input.token));});
 app.use('/workspaces/:workspace/*',async(c,next)=>{c.set('actor',await access.resolveOperatorContext(c.get('operator'),c.req.param('workspace')!,crypto.randomUUID()));await next();});
 app.get('/workspaces/:workspace/self',async c=>{const actor=c.get('actor');const row=await admin.read(actor,"SELECT m.role,CASE WHEN m.role='assigned_seller' THEN 'assigned_seller' WHEN x.operator_id IS NULL THEN 'native_full' ELSE 'collaborator' END AS access_class FROM access_memberships m LEFT JOIN access_collaborators x ON x.operator_id=m.operator_id WHERE m.workspace_id=? AND m.operator_id=?",[actor.workspaceId,c.get('operator').operatorId]);return c.json(row.results[0]);});
 app.get('/workspaces/:workspace/sellers',async c=>c.json(await sellers.list(c.get('actor'))));
 app.put('/workspaces/:workspace/sellers/:id/profile',async c=>{
  const body=z.object({role:z.enum([assignedSeller,fullTeammate])}).strict().parse(await c.req.json());
  await sellers.setProfile(c.get('actor'),operatorId.parse(c.req.param('id')),body.role);
  return c.json({saved:true});
 });
 app.post('/workspaces/:workspace/sellers/shares',async c=>{
  const body=z.object({operatorId,dealId:operatorId,purpose:z.string().trim().min(1).max(1000)}).strict().parse(await c.req.json());
  return c.json(await sellers.share(c.get('actor'),body));
 });
 app.delete('/workspaces/:workspace/sellers/shares/:id',async c=>{
  await sellers.revoke(c.get('actor'),z.uuid().parse(c.req.param('id')));
  return c.json({revoked:true});
 });
 app.get('/workspaces/:workspace/administration',async c=>c.json(await admin.describe(c.get('actor'))));
 app.post('/workspaces/:workspace/invitations',async c=>c.json({...await admin.invite(c.get('actor'),z.object({email:z.email(),role:z.enum(roles),expiresAt:z.iso.datetime()}).strict().parse(await c.req.json())),local:(c.env as {AUTH_LOCAL?:string}|undefined)?.AUTH_LOCAL==='true'}));
 app.put('/workspaces/:workspace/members/:id',async c=>{const body=z.object({role:z.enum(roles),status:z.enum(['active','removed'])}).strict().parse(await c.req.json());await admin.setMembership(c.get('actor'),c.req.param('id'),body.role,body.status);return c.json({saved:true});});
 app.post('/workspaces/:workspace/grants',async c=>c.json(await admin.grant(c.get('actor'),z.object({subjectKind:z.literal('operator'),subjectId:z.string().min(1),resourceType:z.string().min(1),resourceId:z.string().min(1),actions:z.array(z.string()).min(1).max(10),fields:z.array(z.string()).max(100),purpose:z.string().min(1).max(1000),expiresAt:z.iso.datetime().nullable()}).strict().parse(await c.req.json()))));
 app.put('/workspaces/:workspace/grants/:id/entries',async c=>{const body=z.object({include:z.boolean()}).strict().parse(await c.req.json());await admin.setGrantEntries(c.get('actor'),c.req.param('id'),body.include);return c.json({saved:true});});
 app.delete('/workspaces/:workspace/grants/:id',async c=>{await admin.revokeGrant(c.get('actor'),c.req.param('id'));return c.json({revoked:true});});
 app.put('/workspaces/:workspace/roles/:role',async c=>{const role=z.enum(roles).parse(c.req.param('role')),body=z.object({actions:z.array(z.string()).max(10),fields:z.array(z.string()).max(100)}).strict().parse(await c.req.json());await admin.setRoleBundle(c.get('actor'),role,body.actions,body.fields);return c.json({saved:true});});return app;
}
