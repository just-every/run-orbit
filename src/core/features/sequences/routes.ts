import {Hono} from 'hono';
import {z} from 'zod';
import type {AuthenticatedOperator} from '../identity';
import {WorkbenchError} from '../workbench/repository';
import {batchLimit, bodyLimit, stepLimit, subjectLimit} from './contracts';
import {SequenceRepository} from './repository';
import {validEmailContent} from './review';

const id = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const version = z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1);
const email = z.object({subject: z.string().max(subjectLimit), body: z.string().max(bodyLimit)});
const validContent = {message: 'Enter a single-line subject and a nonempty email body.'};
const definition = z.object({
  name: z.string().trim().min(1).max(120),
  steps: z.array(email.strict().refine(validEmailContent, validContent)).min(1).max(stepLimit),
});
const ids = z.array(id).max(batchLimit).refine(values => new Set(values).size === values.length, 'Choose distinct contacts.');
const review = z.object({sequenceId: id, version, contactIds: ids.refine(values => values.length > 0, 'Choose at least one contact.')});
const edit = email.extend({contactId: id, step: z.number().int().min(1).max(stepLimit)}).strict().refine(validEmailContent, validContent);
const approval = review.extend({
  id, reviewHash: z.string().regex(/^[a-f0-9]{64}$/), removed: ids,
  edits: z.array(edit).max(batchLimit * stepLimit)
    .refine(items => new Set(items.map(item => `${item.contactId}:${item.step}`)).size === items.length, 'Edit each email once.'),
}).strict();

export function createSequenceRoutes(db: D1Database, now = () => new Date().toISOString()) {
  const app = new Hono<{Variables: {operator: AuthenticatedOperator}}>();
  const repository = new SequenceRepository(db);
  app.onError((error, c) => {
    if (error instanceof WorkbenchError) return c.json({error: error.message}, error.status);
    if (error instanceof z.ZodError) return c.json({error: error.issues.map(issue => issue.message).join(' ')}, 400);
    if (/runtime_controls\.value/.test(String(error))) return c.json({error: 'Operator permissions changed. Reload the sequence builder.'}, 409);
    throw error;
  });
  app.get('/', async c => c.json(await repository.list(c.get('operator').operatorId)));
  app.post('/', async c => c.json(await repository.save(c.get('operator').operatorId, definition.strict().parse(await c.req.json())), 201));
  app.put('/:id', async c => {
    const {version: expected, ...input} = definition.extend({version}).strict().parse(await c.req.json());
    return c.json(await repository.save(c.get('operator').operatorId, input, {id: id.parse(c.req.param('id')), version: expected}));
  });
  app.post('/reviews', async c => c.json(await repository.preview(c.get('operator').operatorId, review.strict().parse(await c.req.json()))));
  app.get('/approvals/:id', async c => c.json(await repository.approval(c.get('operator').operatorId, id.parse(c.req.param('id')))));
  app.post('/approvals', async c => c.json(await repository.approve(c.get('operator').operatorId, approval.parse(await c.req.json()), now()), 201));
  return app;
}
