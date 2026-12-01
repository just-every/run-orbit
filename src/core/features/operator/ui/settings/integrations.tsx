import {ConnectedProducts} from '../connected-products';
import {ScrollToHash} from '../hash-target';
import {OperatorState} from '../operator-shell';
import {PersonalSlackSettings} from '../personal-slack-settings';
import {ApiCredentialsPanel} from './api-credentials';
import {SettingsArea} from './area';
import {useWorkspaceSettings} from './use-workspace-settings';

/** Settings › Integrations: API access, connected products, and personal Slack mentions. */
export function IntegrationsArea(){
 const settings=useWorkspaceSettings();
 return <SettingsArea title="Integrations">
  <section className="operator-surface settings-card" aria-labelledby="api-access">
   <h2 id="api-access">API access</h2>
   <p className="settings-card__line">Give an integration read access to selected deals and fields with a named, expiring credential.</p>
   {settings.error?<OperatorState kind="error">{settings.error.message}</OperatorState>:
    !settings.data?<OperatorState>Loading workspace settings…</OperatorState>:
    settings.data.owner?.editable?<ApiCredentialsPanel operators={settings.data.operators}/>:
    <p className="settings-card__line">The installation owner manages API credentials.</p>}
   <a href="/docs/api-credentials">Create and use a read credential</a>
  </section>
  <ConnectedProducts operators={settings.data?.operators??[]}/>
  <PersonalSlackSettings/>
  <ScrollToHash ready/>
 </SettingsArea>;
}
