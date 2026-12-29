import {hubspotRoutes} from './hubspot/routes';
import {validatePage} from './hubspot/inventory';
import {HubSpotError,type HubSpotConfig} from './hubspot/provider';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthenticatedOperator } from '../identity';
import {logUnexpected} from '../../platform/unexpected-error';
import { RecordError } from '../records/shared';
import { importInput } from './contracts';
import {importOwners} from './owners';
import { ImportRepository } from './repository';
import {importFailureWords} from './failure-words';
export function createImportRoutes(db:D1Database,config:HubSpotConfig={}){const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>();
 app.onError((error,c)=>{
  if(error instanceof HubSpotError)return c.json({error:error.message,retryAt:error.retryAt},error.status);
  if(error instanceof RecordError)return c.json({error:error.message},error.status);
  logUnexpected('imports',error);
  return c.json({error:importFailureWords(error)},409);
 });
 app.route('/hubspot',hubspotRoutes(db,config));
 const repo=(c:any)=>new ImportRepository(db,c.get('operator'));
 app.get('/',async c=>c.json({imports:await repo(c).list()}));
 app.get('/owners',async c=>{await repo(c).authorized();return c.json({owners:await importOwners(db)});});
 app.post('/dry-run',async c=>{const parsed=importInput.safeParse(await c.req.json());if(!parsed.success)return c.json({error:'Choose supported CSV files, a source account and explicit column mappings.',details:parsed.error.issues.map(i=>i.message)},400);return c.json(await repo(c).dryRun(parsed.data));});
 app.get('/:id',async c=>{const status=await repo(c).status(c.req.param('id')),source=await db.prepare('SELECT summary_json FROM crm_import_hubspot_reviews WHERE review_id=?').bind(c.req.param('id')).first<{summary_json:string}>();return c.json({...status,...source?{hubspot:'sourceWithdrawn' in status?null:JSON.parse(source.summary_json)}:{}});});
 app.post('/:id/apply',async c=>{const parsed=z.object({fingerprint:z.string().regex(/^[a-f0-9]{64}$/),confirmed:z.literal(true)}).strict().safeParse(await c.req.json());if(!parsed.success)return c.json({error:'Review the dry run and confirm its exact result.'},400);const review=await repo(c).review(c.req.param('id'));if(review.fingerprint!==parsed.data.fingerprint||review.plan_json==='null')throw new RecordError(409,'The source review changed or was withdrawn. Start a new dry run.');const source=await db.prepare('SELECT pull_id FROM crm_import_hubspot_reviews WHERE review_id=?').bind(c.req.param('id')).first<{pull_id:string}>();if(source){const page=await validatePage(db,config,c.get('operator'),source.pull_id);if(page)return c.json({...page,id:c.req.param('id')});}return c.json(await repo(c).apply(c.req.param('id'),parsed.data.fingerprint));});
 app.post('/:id/undo',async c=>{if((await c.req.json()).confirmed!==true)return c.json({error:'Confirm undo of this import.'},400);return c.json(await repo(c).undo(c.req.param('id')));});
 return app;
}
