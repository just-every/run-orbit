import {ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {DraftsRepository} from '../drafts/repository';
import {domainEventStatements} from '../effects/event-statements';
import {GraphRecords} from '../graph/repository';
import {refused} from './answers';
import {conversationMail,unavailable} from './conversation-history';
import {clearRequest,letterThread,readLetters,refuseUnlinked,selectLatest} from './correspondence';
import {draftGone} from './discarded-drafts';
import {visibleRecords} from './evidence-cutoff';
import {AgentAccess} from './native-access';

// The thread crosses deals. One letter on a record this agent may not see
// withholds all of it, because a part must never pass for the whole.
const personSql = `WITH ${visibleRecords('?1','?2')},
  ${conversationMail},
  named AS (
    SELECT 'opportunity' AS kind,opportunity_id AS id FROM mail WHERE contact_id=?3
    UNION ALL SELECT x.origin_type,x.origin_id FROM mail m JOIN record_mail_context x ON x.draft_id=m.draft_id WHERE m.contact_id=?3
    UNION ALL SELECT 'opportunity',x.history_opportunity_id FROM mail m JOIN record_mail_context x ON x.draft_id=m.draft_id WHERE m.contact_id=?3
    UNION ALL SELECT every.record_type,every.record_id FROM signal_links person JOIN signals s ON s.id=person.signal_id AND s.type='email.replied'
      JOIN signal_links every ON every.signal_id=s.id WHERE person.record_type='contact' AND person.record_id=?3
  )
  SELECT c.contactability FROM contacts c JOIN visible v ON v.kind='contact' AND v.id=c.id
  WHERE c.id=?3 AND EXISTS(SELECT 1 FROM visible deal WHERE deal.kind='opportunity' AND deal.id=?4)
    AND NOT EXISTS(SELECT 1 FROM named n WHERE n.id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM visible seen WHERE seen.kind=n.kind AND seen.id=n.id))`;

/** A saved draft with every letter between us and its reader, and what answering them takes.
 * The digest leaves only here, beside the exact letters and draft it covers. */
export async function draftThread(bindings:PlatformBindings,ctx:ToolContext,id:string) {
  // It shows their letters as well as ours.
  if (!ctx.scopes.includes('signals:read')) throw refused('insufficient_scope',{scope:'signals:read'});
  const db = bindings.DB, access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
  const draft = await new DraftsRepository(db).findDraft(id);
  if (!draft) throw await draftGone(db,id);
  const contact = draft.recipientContactId;
  // A closed deal keeps its mail as history, so its draft names the deal there.
  const deal = draft.opportunityId ?? await db.prepare('SELECT history_opportunity_id FROM record_mail_context WHERE draft_id=?')
    .bind(id).first<string>('history_opportunity_id');
  if (!contact || !deal) throw new ToolRefusal('resource_unavailable','This draft names no deal and person together, so it answers no thread.',
    {field:'id',next:'Save the answer with orbit.drafts.create, kind opportunity, on a deal of this person. Then read that draft.'});
  const {results:[person]} = await new GraphRecords(db,access,domainEventStatements)
    .read<{contactability:string}>(actor,personSql,[actor.tenantId,actor.workspaceId,contact,deal]);
  if (!person) throw refused('resource_unavailable');
  if (person.contactability!=='contactable') throw new ToolRefusal('resource_unavailable','This person is not to be contacted, so there is nothing to answer.',
    {field:'id',next:'Leave them alone in every channel. Only a person can lift a refusal, in Orbit.'});
  await refuseUnlinked(db,contact);
  const {rows,messages,latest,last,waiting,unclear} = await letterThread(db,contact);
  if (unclear) unavailable(selectLatest);
  const inbound = (await readLetters(rows)).map(letter=>letter.text);
  const ids = {opportunity_id:deal,contact_id:contact,message_id:last?.id??null,evidence_id:null,reply_signal_id:latest?.id??null};
  return {draft,
    thread:{contact_id:contact,
      messages:messages.map(({id,approved_at,subject,body})=>({id,approved_at,subject,body})),
      replies:inbound.map(([id,source_event_id,subject,body],index)=>({id,source_event_id,received_at:rows[index]!.received_at,subject,body}))},
    answer:waiting ? {id:draft.id,revision:draft.revision,...ids,
      clear_request_sha256:await clearRequest(ids,messages,inbound,draft)} : null};
}
