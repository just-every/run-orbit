import {ToolRefusal,type ToolDefinition} from '../../../base/modules/agent-door/index.ts';
import {AccessError} from '../access/errors';
import {RecordError} from '../records/shared';
import {DelegationError} from '../delegation/protocol';
import {DraftRevisionConflict} from '../drafts/service';
import {WorkbenchError} from '../workbench/repository';

/** Native refusal semantics survive the shared transport; restricted and absent
 * records have the same public shape. Unknown failures remain failures. */
function refusal(error:unknown):never {
  if(error instanceof AccessError)throw new ToolRefusal(error.code==='permission'?'resource_unavailable':error.code==='conflict'?'revision_conflict':error.code==='validation'?'invalid_arguments':'native_unavailable');
  if(error instanceof RecordError)throw new ToolRefusal([403,404].includes(error.status)?'resource_unavailable':error.status===409?'revision_conflict':'invalid_arguments');
  if(error instanceof DelegationError)throw new ToolRefusal(({NOT_FOUND:'resource_unavailable',SCOPE_DENIED:'resource_unavailable',DELEGATION_INVALID:'unauthenticated',REVISION_CONFLICT:'revision_conflict',AUDIENCE_CHANGED:'audience_changed',OPERATION_CONFLICT:'idempotency_conflict'} as Record<string,string>)[error.code]??error.code.toLowerCase());
  // A draft the record's own rules refuse (a contact not on the deal, one that must not be contacted) says why, so the caller can correct it.
  if(error instanceof WorkbenchError)throw error.status===400||error.status===409?new ToolRefusal('invalid_arguments',error.message,{reason:error.message}):new ToolRefusal('resource_unavailable');
  if(error instanceof DraftRevisionConflict)throw new ToolRefusal('revision_conflict');
  throw error;
}
export function nativeTool(tool:ToolDefinition):ToolDefinition {
  const wrap = <A extends unknown[],R>(fn:(...args:A)=>R|Promise<R>) => async(...args:A):Promise<R>=>{try{return await fn(...args);}catch(error){return refusal(error);}};
  return {...tool,classify:wrap(tool.classify),run:wrap(tool.run),...(tool.revision?{revision:wrap(tool.revision)}:{}),...(tool.summary?{summary:wrap(tool.summary)}:{}),...(typeof tool.authority==='function'?{authority:wrap(tool.authority)}:{}),...(tool.target?{target:wrap(tool.target)}:{})};
}
