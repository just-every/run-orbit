import { editorLeaf } from "../editor/leaf";
import { createFileRoute } from '@tanstack/react-router';
import { loadSetup } from '../core/features/setup/loader';
import { SetupPage } from '../core/features/setup/ui/setup-page';

const text = (value: unknown, max: number) => typeof value === 'string' && value ? value.slice(0, max) : undefined;

export const Route = createFileRoute('/setup')({
  validateSearch: (search: Record<string, unknown>): { error?: string; returnTo?: string } => ({ error: text(search.error, 300), returnTo: text(search.returnTo, 2048) }),
  loader: () => loadSetup(),
  component: editorLeaf(SetupRoute),
});

function SetupRoute() {
  const view = Route.useLoaderData();
  const { error, returnTo } = Route.useSearch();
  return <SetupPage view={{ ...view, error, returnTo }} />;
}
