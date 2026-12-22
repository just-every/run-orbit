import {editorLeaf} from '../editor/leaf';
import {createFileRoute} from '@tanstack/react-router';
import {SwitchOnPage} from '../core/features/switch-on/ui/switch-on-page';
export const Route=createFileRoute('/app/settings/mail/switch-on')({head:()=>({meta:[{title:'Before you switch on'}]}),component:editorLeaf(SwitchOnPage)});
