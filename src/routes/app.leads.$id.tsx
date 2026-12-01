import { createFileRoute, notFound } from '@tanstack/react-router';
import { z } from 'zod';
import { editorLeaf } from '../editor/leaf';
import { loadLead } from '../core/features/records/leads/loaders';
import { leadId } from '../core/features/records/leads/schema';
import { LeadPage } from '../core/features/records/leads/ui';

export const Route = createFileRoute('/app/leads/$id')({
  validateSearch: z.object({ error: z.string().max(500).optional().catch(undefined) }),
  loader: ({ params: { id } }) => {
    if (!leadId.safeParse(id).success) throw notFound();
    return loadLead({ data: id });
  },
  component: editorLeaf(Page),
});

function Page() {
  return <LeadPage {...Route.useLoaderData()} error={Route.useSearch().error} />;
}
