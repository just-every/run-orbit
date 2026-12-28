import {Hono} from 'hono';
import type {AppEnvironment} from '../../shared/expansion-contracts';
import {AccessService} from '../access/service';
import {check} from '../access/errors';
import {domainEventStatements} from '../effects/event-statements';
import {CostLedger} from './costs';
import {SourceResultsReader} from './results';

/** A person's own view of source results and costs. The agent tools use the same services. */
export function createSourceRoutes(db:D1Database) {
  const app = new Hono<AppEnvironment>(), access = new AccessService(db);
  const results = new SourceResultsReader(db,access,domainEventStatements), costs = new CostLedger(db,access,domainEventStatements);
  const flags = ['unattributed','missingJobCost','includeRemoved','includeRetained'];
  // Query values arrive as text. The shared input schemas still decide what is valid.
  const query = (values:Record<string,string>) => Object.fromEntries(Object.entries(values).map(([key,value]) =>
    [key,key==='limit' ? Number(value) : flags.includes(key) ? value==='true' : value]));
  app.get('/results',async c => c.json(await results.results(c.get('actor'),query(c.req.query()))));
  app.get('/deals',async c => c.json(await results.deals(c.get('actor'),query(c.req.query()))));
  app.get('/costs',async c => c.json(await costs.list(c.get('actor'),query(c.req.query()))));
  app.post('/costs',async c => c.json(await costs.record(c.get('actor'),await c.req.json()),201));
  app.post('/costs/:id',async c => {
    const {revision,...change} = await c.req.json<Record<string,unknown>>();
    check(Number.isInteger(revision),'Give the revision you read.');
    return c.json(await costs.correct(c.get('actor'),{...change,id:c.req.param('id')},revision as number));
  });
  return app;
}
