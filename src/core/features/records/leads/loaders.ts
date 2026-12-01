import { createServerFn } from '@tanstack/react-start';
import { notFound, redirect } from '@tanstack/react-router';
import { z } from 'zod';
import { leadId, leadStatus } from './schema';

async function nativeLeads() {
  const [{ env }, { operatorFromRequest, archiveRestoring }, { isFullOperator }, { LeadRepository }, { AccessService }, { legacyDatabase }] = await Promise.all([
    import('cloudflare:workers'), import('../../../platform/request.server'), import('../../access/identity-class'), import('./repository'),
    import('../../access/service'), import('../../access/legacy-database'),
  ]);
  const db = (env as unknown as { DB: D1Database }).DB;
  const operator = await operatorFromRequest();
  if (!operator) throw redirect({ href: '/signin?returnTo=%2Fapp%2Fleads', statusCode: 302 });
  if (!await isFullOperator(db, operator.operatorId)) throw redirect({ to: '/app/shared-records', statusCode: 302 });
  if (await archiveRestoring()) throw redirect({ to: '/app/settings/data', statusCode: 302 });
  const actor = await new AccessService(db).authorizeLegacy(operator, crypto.randomUUID());
  return new LeadRepository(legacyDatabase(db, actor));
}

export const loadLeads = createServerFn({ method: 'GET' })
  .validator(z.object({ status: leadStatus.optional(), before: leadId.optional() }))
  .handler(async ({ data }) => (await nativeLeads()).list(data.status ?? null, data.before ?? null));

export const loadLead = createServerFn({ method: 'GET' })
  .validator(leadId)
  .handler(async ({ data }) => {
    const repository = await nativeLeads();
    const { RecordError } = await import('../shared');
    try {
      const detail = await repository.detail(data);
      const options = detail.lead.status === 'qualified' ? await repository.conversionOptions(detail.lead) : null;
      return { ...detail, options };
    } catch (error) {
      if (error instanceof RecordError && error.status === 404) throw notFound();
      throw error;
    }
  });
