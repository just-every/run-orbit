import { editorLeaf } from "../editor/leaf";
import { createFileRoute } from "@tanstack/react-router";
import { OpportunityRecordPage } from "../core/features/operator/ui/record/opportunity-record";
import { loadOpportunityQueueAction } from "../core/app/loaders";
import { operatorDetailErrors, requireDetailId } from './-operator-detail';
export const Route = createFileRoute("/app/opportunities/$id")({
  beforeLoad: ({ params }) => requireDetailId(params.id, 'opportunity'),
  loader: ({ params }) => loadOpportunityQueueAction({ data: params.id }),
  ...operatorDetailErrors('opportunity'),
  component: editorLeaf(OpportunityRoute),
});

function OpportunityRoute() { return <OpportunityRecordPage initialQueueAction={Route.useLoaderData()} />; }
