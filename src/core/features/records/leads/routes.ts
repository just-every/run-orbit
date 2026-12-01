import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AuthenticatedOperator } from '../../identity';
import { logUnexpected } from '../../../platform/unexpected-error';
import { typedFields } from '../typed-fields';
import { RecordError } from '../shared';
import { LeadRepository } from './repository';
import { leadActivity, leadConversion, leadId, leadStatus, newLead } from './schema';

function isForm(c: Context) {
  return c.req.header('content-type')?.startsWith('application/x-www-form-urlencoded');
}

async function body(c: Context) {
  try {
    return isForm(c) ? Object.fromEntries(await c.req.formData()) : await c.req.json();
  } catch {
    throw new RecordError(400, 'Enter valid lead details.');
  }
}

function parse<T>(schema: z.ZodType<T>, input: unknown, message: string): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new RecordError(400, message);
  return result.data;
}

async function conversionForm(db: D1Database, form: Record<string, string>) {
  const { stageId, title, valueCents, ownerId, expectedCloseAt, expectedContactId, expectedCompanyId } = form;
  const fields = async (prefix: string, kind: 'contact' | 'company' | 'opportunity') => {
    const definitions = await typedFields(db, kind);
    return Object.fromEntries(definitions.filter(field => !field.archived).flatMap<[string, string | number | boolean]>(field => {
      const value = form[prefix + '.' + field.field_key];
      if (!value) return [];
      if (field.value_type === 'number') return [[field.field_key, Number(value)]];
      if (field.value_type === 'boolean' && ['true', 'false'].includes(value)) return [[field.field_key, value === 'true']];
      if (field.value_type === 'datetime' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
        return [[field.field_key, value + ':00.000Z']];
      }
      return [[field.field_key, value]];
    }));
  };
  const [contactFields, companyFields, dealFields] = await Promise.all([
    fields('contactFields', 'contact'), fields('companyFields', 'company'), fields('dealFields', 'opportunity'),
  ]);
  return {
    stageId, title, valueCents: valueCents ? Number(valueCents) : undefined, ownerId: ownerId === '' ? null : ownerId,
    expectedContactId: expectedContactId === '' ? null : expectedContactId,
    expectedCompanyId: expectedCompanyId === '' ? null : expectedCompanyId,
    expectedCloseAt: /^\d{4}-\d{2}-\d{2}$/.test(expectedCloseAt) ? expectedCloseAt + 'T00:00:00.000Z' : expectedCloseAt || undefined,
    contactFields, companyFields, dealFields,
  };
}

export function createLeadRoutes(db: D1Database) {
  const app = new Hono<{ Variables: { operator: AuthenticatedOperator } }>(), leads = new LeadRepository(db);
  const detailPage = (id: string) => '/app/leads/' + id;
  const idFrom = (c: Context) => parse(leadId, c.req.param('id'), 'Invalid lead ID.');

  app.onError((error, c) => {
    if (!(error instanceof RecordError)) logUnexpected('leads', error);
    const message = error instanceof RecordError ? error.message : 'The lead operation failed. Reload and try again.';
    if (isForm(c)) {
      const id = leadId.safeParse(c.req.param('id'));
      return c.redirect((id.success ? detailPage(id.data) : '/app/leads') + '?error=' + encodeURIComponent(message), 303);
    }
    return c.json({ error: message }, error instanceof RecordError ? error.status : 500);
  });

  app.get('/', async c => {
    const query = parse(z.object({ status: leadStatus.optional(), before: leadId.optional() }).strict(),
      c.req.query(), 'Choose a valid lead status and page.');
    return c.json(await leads.list(query.status ?? null, query.before ?? null));
  });
  app.post('/', async c => {
    const input = parse(newLead, await body(c), 'Enter a name, valid email, company, source and consent. Use a bare domain if supplied.');
    const result = await leads.create(input, c.get('operator').operatorId);
    return isForm(c) ? c.redirect(detailPage(result.id), 303) : c.json(result, 201);
  });
  app.get('/:id', async c => c.json(await leads.detail(idFrom(c))));
  app.post('/:id/activities', async c => {
    const id = idFrom(c);
    const input = parse(leadActivity, await body(c), 'Choose an activity type and enter its details.');
    const result = await leads.log(id, input, c.get('operator').operatorId);
    return isForm(c) ? c.redirect(detailPage(id), 303) : c.json(result, 201);
  });
  app.post('/:id/qualify', async c => {
    const id = idFrom(c), result = await leads.qualify(id, c.get('operator').operatorId);
    return isForm(c) ? c.redirect(detailPage(id), 303) : c.json(result);
  });
  app.post('/:id/erase', async c => {
    const id = idFrom(c), input = await body(c);
    if (input?.confirmed !== (isForm(c) ? 'true' : true)) throw new RecordError(400, 'Confirm erasing the lead.');
    const result = await leads.erase(id, c.get('operator').operatorId);
    return isForm(c) ? c.redirect('/app/leads', 303) : c.json(result);
  });
  app.post('/:id/convert', async c => {
    const id = idFrom(c), raw = await body(c);
    const input = parse(leadConversion, isForm(c) ? await conversionForm(db, raw) : raw, 'Enter a deal title, select a stage and check the deal details.');
    const result = await leads.convert(id, input, c.get('operator').operatorId);
    return isForm(c) ? c.redirect(detailPage(id), 303) : c.json(result);
  });
  return app;
}
