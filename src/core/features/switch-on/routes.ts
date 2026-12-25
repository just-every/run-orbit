import {Hono} from 'hono';
import {isFullOperator} from '../access/identity-class';
import type {AuthenticatedOperator} from '../identity';
import {RecordError} from '../records/shared';
import {readSwitchOnPlan} from './comparison';
import {SwitchOnRepository} from './repository';

/** The owner's page. Nothing under this path drafts, enrols, approves or sends. */
export function createSwitchOnRoutes(db:D1Database, senderReady:boolean) {
  const app = new Hono<{Variables:{operator:AuthenticatedOperator}}>(), repository = new SwitchOnRepository(db);
  app.onError((error,c)=>{ if (error instanceof RecordError) return c.json({error:error.message},error.status); throw error; });
  app.use('*',async (c,next)=>{
    if (!await isFullOperator(db,c.get('operator').operatorId)) return c.json({error:'This page needs a full operator.'},403);
    await next();
  });
  app.get('/',async c=>{
    const {email,from,to} = c.req.query();
    return c.json(await readSwitchOnPlan(db,email ? {emails:[email]} : from || to ? {period:{from,to}} : {},senderReady));
  });
  app.post('/logs',async c=>c.json(await repository.loadLog(await c.req.json(),{operatorId:c.get('operator').operatorId,agent:null})));
  app.delete('/logs/:id',async c=>c.json(await repository.removeLog(c.req.param('id'),{operatorId:c.get('operator').operatorId,agent:null})));
  app.put('/first-emails',async c=>c.json(await repository.holdFirstEmails(await c.req.json(),{operatorId:c.get('operator').operatorId,agent:null})));
  return app;
}
