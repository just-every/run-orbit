import {policyState} from '../../../base/modules/agent-door/policy-store.ts';
import {decide,type Decision} from '../../../base/modules/agent-door/policy/decide.ts';
import type {Agent} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {installationTrust} from './installation-trust';

const meaning:Record<Decision['result'],string>={
  autonomous:'Company policy lets this agent send a first email without asking.',
  review:'Company policy lets this agent send a first email. A person reviews it afterwards.',
  approval:'Company policy asks a person to approve each first email. Give them the draft page to read before you submit it.',
  blocked:'Company policy does not let this agent send a first email. A person can send the saved draft from its page.',
  unset:'Company policy does not yet say whether an agent may send a first email. A person decides that first.',
};

/** What the saved company policy says now about this agent's email to someone new. The send call decides again,
 * with the day's limits and every other rule. */
export async function firstEmailPolicy(bindings:PlatformBindings,agent:Readonly<Agent>) {
  const {document,revision}=await policyState({options:{db:bindings.DB,trust:installationTrust(bindings),origin:bindings.AUTH_ORIGIN!}});
  const {result}=decide({document,revision,usageToday:()=>0,
    call:{seed:'orbit',specialist:agent.specialist??null,agent:agent.id,classes:[{class:'external',facts:{measure:1,counterparty:'new'}}]}});
  return {decision:result,says:meaning[result]};
}
