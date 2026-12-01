import { Hono } from 'hono';
import { ZodError } from 'zod';
import { boundedRequestBody, RequestBodyTooLarge } from '../../platform/bounded-request-body';
import { systemClock, type Clock } from '../../platform/clock';
import { logUnexpected } from '../../platform/unexpected-error';
import { AccessError } from '../access/errors';
import type { AuthenticatedOperator } from '../identity';
import { RecordError } from '../records/shared';
import { approvalInput, productInput, recordId, versionInput } from './input';
import { QuoteRepository } from './repository';

async function readForm(request: Request) {
  try {
    const body = await boundedRequestBody(request, 32 * 1024);
    return await new Request(request, { body }).formData();
  } catch (error) {
    if (error instanceof RequestBodyTooLarge) throw new RecordError(413, 'This quote form exceeds 32 KiB.');
    throw new RecordError(400, 'Submit a quote form.');
  }
}

export function createQuoteRoutes(db: D1Database, clock: Clock = systemClock) {
  const app = new Hono<{ Variables: { operator: AuthenticatedOperator } }>();
  const repository = new QuoteRepository(db, clock);
  const dealPath = '/opportunities/:id';
  app.onError((error, c) => {
    if (error instanceof AccessError || error instanceof RecordError) return c.json({ error: error.message }, error.status);
    if (error instanceof ZodError) {
      return c.json({ error: 'Check the recipient, dates, USD prices, quantities, discounts and tax treatment.' }, 400);
    }
    logUnexpected('quotes', error);
    return c.json({ error: 'Orbit could not confirm the quote operation. Reload before retrying.' }, 503);
  });
  app.get(dealPath, async c => {
    const id = recordId.parse(c.req.param('id'));
    return c.json(await repository.workspace(await repository.actor(c.get('operator')), id));
  });
  app.post(dealPath + '/products', async c => {
    const id = recordId.parse(c.req.param('id'));
    const product = productInput.safeParse(Object.fromEntries(await readForm(c.req.raw)));
    if (!product.success) return c.json({ error: 'Enter a product name and a valid USD price.' }, 400);
    const saved = await repository.addProduct(await repository.actor(c.get('operator')), id, product.data);
    return c.req.header('Accept') === 'application/json' ? c.json(saved, 201) : c.redirect(`/app/opportunities/${id}#deal-quotes`, 303);
  });
  app.post(dealPath + '/versions', async c => {
    const id = recordId.parse(c.req.param('id'));
    const form = await readForm(c.req.raw);
    const { companyId, previousVersion, recipientId, expiresOn, taxKind: kind, taxRate, taxReason } = Object.fromEntries(form);
    const productIds = form.getAll('productId'), quantities = form.getAll('quantity');
    const prices = form.getAll('unitCents'), discounts = form.getAll('discountBps');
    if ([quantities, prices, discounts].some(values => values.length !== productIds.length)) {
      return c.json({ error: 'Enter a quantity, price and discount for each quote line.' }, 400);
    }
    const input = versionInput.parse({
      companyId, previousVersion, recipientId, expiresOn,
      tax: kind === 'collect' ? { kind, rateBps: taxRate } : { kind, reason: taxReason },
      lines: productIds.map((productId, i) => ({ productId, quantity: quantities[i], unitCents: prices[i], discountBps: discounts[i] })),
    });
    const saved = await repository.save(await repository.actor(c.get('operator')), id, input);
    return c.req.header('Accept') === 'application/json' ? c.json(saved, 201) : c.redirect(`/app/opportunities/${id}#deal-quotes`, 303);
  });
  app.post(dealPath + '/versions/:versionId/approve', async c => {
    const id = recordId.parse(c.req.param('id')), versionId = recordId.parse(c.req.param('versionId'));
    const input = approvalInput.parse(Object.fromEntries(await readForm(c.req.raw)));
    const quote = await repository.approve(await repository.actor(c.get('operator')), id, versionId, input.recipientId);
    return c.req.header('Accept') === 'application/json' ? c.json(quote) : c.redirect(`/app/opportunities/${id}#deal-quotes`, 303);
  });
  app.get(dealPath + '/versions/:versionId/pdf', async c => {
    const id = recordId.parse(c.req.param('id')), versionId = recordId.parse(c.req.param('versionId'));
    const { bytes, version } = await repository.pdf(await repository.actor(c.get('operator')), id, versionId);
    return c.body(bytes, 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="quote-${id}-v${version}.pdf"`,
      'X-Content-Type-Options': 'nosniff',
    });
  });
  return app;
}
