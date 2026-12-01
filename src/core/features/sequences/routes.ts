import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { boundedRequestBody, RequestBodyTooLarge } from '../../platform/bounded-request-body';
import type { AuthenticatedOperator } from '../identity';
import { sequenceLimits } from './model';
import { SequenceError, SequenceRepository } from './repository';

const id = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const revision = z.number().int().positive();
const delay = z.number().int().min(0).max(sequenceLimits.delay);
const instructions = z.string().trim().min(1).max(sequenceLimits.instructions);
const step = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('email'), delayBusinessDays: delay,
    subject: z.string().trim().min(1).max(sequenceLimits.subject).regex(/^[^\r\n]+$/),
    body: z.string().min(1).max(sequenceLimits.body).refine(text => text.trim().length > 0) }),
  z.strictObject({ kind: z.literal('wait'), delayBusinessDays: delay.min(1) }),
  z.strictObject({ kind: z.literal(['call', 'meeting', 'linkedin']), delayBusinessDays: delay, instructions }),
]);
const content = z.strictObject({
  name: z.string().trim().min(1).max(sequenceLimits.name),
  visibility: z.enum(['private', 'workspace']),
  steps: z.array(step).min(1).max(sequenceLimits.steps),
});

async function parseBody<T>(c: Context, schema: z.ZodType<T>) {
  try {
    const bytes = await boundedRequestBody(c.req.raw, 640 * 1024);
    const result = schema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return result.success ? { data: result.data } : {
      response: c.json({ error: 'Enter a name, visibility and valid steps with whole business-day delays.' }, 400),
    };
  } catch (error) {
    return { response: error instanceof RequestBodyTooLarge
      ? c.json({ error: 'Sequence content exceeds 640 KiB.' }, 413)
      : c.json({ error: 'Request body must be valid JSON.' }, 400) };
  }
}

export function createSequenceRoutes(db: D1Database) {
  const app = new Hono<{ Variables: { operator: AuthenticatedOperator } }>();
  const repository = new SequenceRepository(db);
  app.onError((error, c) => {
    if (error instanceof SequenceError) return c.json({ error: error.message }, error.status);
    throw error;
  });
  app.get('/', async c => c.json({ sequences: await repository.list(c.get('operator').operatorId) }));
  app.get('/:id', async c => {
    const key = id.safeParse(c.req.param('id'));
    if (!key.success) return c.notFound();
    return c.json(await repository.detail(c.get('operator').operatorId, key.data));
  });
  app.get('/:id/revisions/:revision', async c => {
    const key = id.safeParse(c.req.param('id'));
    const version = revision.safeParse(Number(c.req.param('revision')));
    if (!key.success || !version.success) return c.notFound();
    return c.json(await repository.readRevision(c.get('operator').operatorId, key.data, version.data));
  });
  app.post('/', async c => {
    const input = await parseBody(c, content);
    if (input.response) return input.response;
    return c.json(await repository.create(c.get('operator').operatorId, input.data), 201);
  });
  app.put('/:id', async c => {
    const key = id.safeParse(c.req.param('id'));
    if (!key.success) return c.notFound();
    const input = await parseBody(c, content.extend({ revision }));
    if (input.response) return input.response;
    return c.json(await repository.revise(c.get('operator').operatorId, key.data, input.data.revision, input.data));
  });
  app.post('/:id/copy', async c => {
    const key = id.safeParse(c.req.param('id'));
    if (!key.success) return c.notFound();
    const input = await parseBody(c, z.strictObject({ revision }));
    if (input.response) return input.response;
    return c.json(await repository.copy(c.get('operator').operatorId, key.data, input.data.revision), 201);
  });
  return app;
}
