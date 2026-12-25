import {CollaboratorConsole} from '../../../access/collaborator-console';
import {FoldWorkspace} from '../../../fold-ui/workspace';
import {OperatorSettings} from '../operator-settings';
import {OperatorState} from '../operator-shell';
import {OwnerSettings} from '../owner-settings';
import {SignInPolicy} from '../sign-in-policy';
import {SettingsArea} from './area';
import {LinkCard} from './link-card';
import {useWorkspaceSettings} from './use-workspace-settings';

/** Settings › Team: the people with full access, the owner's email, sign-in, collaborators and connected applications. */
export function TeamArea(){
 const settings=useWorkspaceSettings();
 return <SettingsArea title="Team">
  {settings.error?<OperatorState kind="error">{settings.error.message}</OperatorState>:null}
  {settings.data?<><OperatorSettings operators={settings.data.operators} local={settings.data.local} onChanged={settings.changed}/><OwnerSettings owner={settings.data.owner} onSaved={settings.changed}/>{settings.data.owner?.editable?<section className="operator-surface settings-card" aria-labelledby="team-owner-key"><h2 id="team-owner-key">Owner key</h2><p className="settings-card__line">Sign in without email and without anyone else: make an owner key, keep it in your password manager, and use Sign in with your owner key on the sign-in page.</p><a href="/auth/owner-key">Owner key</a></section>:null}{settings.data.owner?.editable?<LinkCard title="Your own agent" text="Make a key for an agent you run, such as Claude Code or Codex, see what it did last and stop it." href="/agents/keys"/>:null}</>:settings.error?null:<OperatorState>Loading your team…</OperatorState>}
  <SignInPolicy/>
  {/* Drawn once the settings are in: a new list of operators draws it again, and what somebody typed here would be gone. */}
  {settings.loading?null:<FoldWorkspace key={JSON.stringify(settings.data?.operators)} embedded title="Collaborators">{workspace=><CollaboratorConsole workspaceId={workspace}/>}</FoldWorkspace>}
  <LinkCard title="Shared records" text="The records each collaborator can see or change." href="/app/shared-records"/>
  <LinkCard title="Connected applications" text="Applications that work in Orbit for one of your team." href="/delegation/settings"/>
 </SettingsArea>;
}
