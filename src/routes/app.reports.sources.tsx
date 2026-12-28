import {createFileRoute} from '@tanstack/react-router';
import {editorLeaf} from '../editor/leaf';
import {FoldWorkspace} from '../core/features/fold-ui/workspace';
import {SourcePage,type SourceSearch} from '../core/features/reports/source-page';
const day=(value:unknown)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:undefined;
/** Lead sources: a static segment, so it wins over a report id. The weeks are left out when they are the last eight. */
const sourceSearch=(search:Record<string,unknown>):SourceSearch=>({from:day(search.from),through:day(search.through),payments:search.payments===true ? true : undefined});
export const Route=createFileRoute('/app/reports/sources')({validateSearch:sourceSearch,component:editorLeaf(SourceRoute)});

function SourceRoute(){const search=Route.useSearch();return <FoldWorkspace title="Reports">{workspace=><SourcePage workspace={workspace} search={search}/>}</FoldWorkspace>;}
