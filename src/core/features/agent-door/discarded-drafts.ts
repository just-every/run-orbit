import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {discardedDraft,type DiscardedDraft} from '../drafts/discard';
import {refused} from './answers';

export const discardedWords=(draft:DiscardedDraft)=>
  `This draft was discarded by ${draft.by??'a person'} at ${draft.at}${draft.reason?`, with the reason “${draft.reason}”`:', without a reason'}.`;

export const discardedNext=(draft:DiscardedDraft)=>draft.byAgent
  ? 'An agent withdrew this draft, so no person refused the message. Save another with orbit.drafts.create if the deal still needs one.'
  : `A person refused this message. Do not write it again unless ${draft.reason?'the reason or the person asks':'the person asks'} for another. If you are unsure, ask the person you work for.`;

/** What an agent reads where a discarded draft was. */
export const discardedAnswer=(id:string,draft:DiscardedDraft)=>({id,at:draft.at,by:draft.by,by_person:!draft.byAgent,
  reason:draft.reason,subject:draft.subject,revision:draft.revision,opportunity_id:draft.opportunityId,next:discardedNext(draft)});

/** The refusal for a call that needs the saved draft: discarded, when it was, else unknown. */
export async function draftGone(db:D1Database,id:string):Promise<ToolRefusal> {
  const draft=await discardedDraft(db,id);
  if(!draft)return refused('resource_unavailable');
  const {next,...discarded}=discardedAnswer(id,draft);
  return new ToolRefusal('resource_unavailable',`${discardedWords(draft)} Nothing was changed.`,{reason:discardedWords(draft),next,discarded});
}
