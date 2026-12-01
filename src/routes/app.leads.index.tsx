import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { editorLeaf } from '../editor/leaf';
import { loadLeads } from '../core/features/records/leads/loaders';
import { leadId, leadStatus } from '../core/features/records/leads/schema';
import { LeadsInbox } from '../core/features/records/leads/ui';

export const Route = createFileRoute('/app/leads/')({
  validateSearch: z.object({
    status: leadStatus.optional().catch(undefined),
    before: leadId.optional().catch(undefined),
    error: z.string().max(500).optional().catch(undefined),
  }),
  loaderDeps: ({ search: { status, before } }) => ({ status, before }),
  loader: ({ deps }) => loadLeads({ data: deps }),
  component: editorLeaf(Page),
});

function Page() {
  return <LeadsInbox {...Route.useLoaderData()} {...Route.useSearch()} />;
}
