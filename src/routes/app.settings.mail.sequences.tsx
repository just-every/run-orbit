import { createFileRoute } from '@tanstack/react-router';
import { SequencesPage } from '../core/features/sequences/ui/sequences-page';
import { editorLeaf } from '../editor/leaf';

export const Route = createFileRoute('/app/settings/mail/sequences')({ component: editorLeaf(SequencesPage) });
