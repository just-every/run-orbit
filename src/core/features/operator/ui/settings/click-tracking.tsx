import {useEffect,useState,type FormEvent} from 'react';
import type {ClickTrackingSettings} from '../../../outreach/click-tracking-settings';
import {recordsRequest} from '../records-api';
import {OperatorState} from '../operator-shell';

type Settings=ClickTrackingSettings&{editable:boolean};

export function ClickTrackingSettingsCard(){
 const [settings,setSettings]=useState<Settings>();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{
  let active=true;
  void recordsRequest<Settings>('settings/click-tracking').then(value=>{if(active)setSettings(value);},error=>{if(active)setError((error as Error).message);});
  return ()=>{active=false;};
 },[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!settings?.editable)return;
  setBusy(true);setError('');setSaved(false);
  try{setSettings(await recordsRequest<Settings>('settings/click-tracking','PUT',{enabled:settings.enabled,disclosure:settings.disclosure}));setSaved(true);}
  catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <section className="operator-surface settings-card" aria-labelledby="click-tracking-title">
  <h2 id="click-tracking-title">Email click tracking</h2>
  <p className="settings-card__line">Allow reps to opt in for individual single-recipient emails. Turning this off stops collection on links already sent. The links still work.</p>
  {settings?.editable?<form className="workbench-form" onSubmit={event=>void submit(event)}>
   <fieldset disabled={busy}>
    <div className="settings-check"><label><input type="checkbox" checked={settings.enabled} onChange={event=>{setSettings({...settings,enabled:event.target.checked});setSaved(false);}}/> Allow click tracking in this workspace</label></div>
    <label>Disclosure in tracked email<input required maxLength={1000} value={settings.disclosure} onChange={event=>{setSettings({...settings,disclosure:event.target.value});setSaved(false);}}/></label>
    <p>Use this only where your business has a basis to collect click data.</p>
    <p><a href="/mail/click-privacy">Email link privacy notice</a></p>
    <button type="submit" className="operator-button">Save click tracking settings</button>
   </fieldset>
  </form>:settings?<p>{settings.enabled?'Enabled.':'Off.'} Only the installation owner can change this setting.</p>:!error&&<OperatorState>Loading click tracking settings…</OperatorState>}
  {saved&&<OperatorState>Click tracking settings saved.</OperatorState>}
  {error&&<OperatorState kind="error">{error}</OperatorState>}
 </section>;
}
