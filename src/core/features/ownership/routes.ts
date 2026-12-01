import {Hono} from 'hono';
import {z} from 'zod';
import type {AuthenticatedOperator} from '../identity';
import {CompanyContactOwnerRules} from './company-rules';
import {companyOwnerModes} from './company-rule-types';
import {OwnershipRepository} from './repository';
export function createOwnershipRoutes(db:D1Database){
 const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>(),repo=new OwnershipRepository(db),id=z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
 const rules=new CompanyContactOwnerRules(db),mode=z.enum(companyOwnerModes);
 app.get('/company-rule/:companyId',async c=>{
  const company=id.safeParse(c.req.param('companyId'));
  if(!company.success)return c.json({error:'Choose a company.'},400);
  return c.json(await rules.status(company.data,c.get('operator').operatorId));
 });
 app.post('/company-rule/:companyId/preview',async c=>{
  const company=id.safeParse(c.req.param('companyId')),input=z.object({mode}).strict().safeParse(await c.req.json());
  if(!company.success||!input.success)return c.json({error:'Choose a company and an assignment mode.'},400);
  return c.json(await rules.preview(company.data,input.data.mode,c.get('operator').operatorId));
 });
 app.put('/company-rule/:companyId',async c=>{
  const company=id.safeParse(c.req.param('companyId')),input=z.object({mode,review:z.string().min(1).max(100000)}).strict().safeParse(await c.req.json());
  if(!company.success||!input.success)return c.json({error:'Preview the rule before applying it.'},400);
  return c.json(await rules.apply(company.data,input.data.mode,input.data.review,c.get('operator').operatorId));
 });
 app.post('/review',async c=>{
  const input=z.object({kind:z.enum(['contact','company']),ids:z.array(id).min(1).max(100).refine(values=>new Set(values).size===values.length),ownerId:id.nullable()}).strict().safeParse(await c.req.json());
  if(!input.success)return c.json({error:'Review one to 100 distinct contacts or companies and choose an owner or Unassigned.'},400);
  return c.json(await repo.review(input.data.kind,input.data.ids,input.data.ownerId,c.get('operator').operatorId));
 });
 app.get('/:id',async c=>{if(!id.safeParse(c.req.param('id')).success)return c.json({error:'Invalid ownership review.'},400);return c.json(await repo.describe(c.req.param('id'),c.get('operator').operatorId));});
 for(const action of ['apply','undo'] as const)app.post(`/:id/${action}`,async c=>{
  if(!id.safeParse(c.req.param('id')).success||!z.object({}).strict().safeParse(await c.req.json()).success)return c.json({error:'Use the saved ownership review.'},400);
  return c.json(await repo[action](c.req.param('id'),c.get('operator').operatorId));
 });
 return app;
}
