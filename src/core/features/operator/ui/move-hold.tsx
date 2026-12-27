import './move-hold.css';

/** Show the hold before file selection, which can itself start a preview. */
export function MoveHold() {
  return <div className="move-hold" role="note" aria-label="Orbit 0.4.70 and 0.4.71 hold">
    <p><strong>Do not load or reload customer, lead or unsubscribe lists or send logs. Keep sending off. Preserve every stop.</strong></p>
    <p>Skip previews, corrections, dry runs, Apply and Resume. Do not rehearse with customer data. Leave earlier loads in place. Keep original evidence at its source. Do not exchange stops. Do not undo, replay or restore an older copy.</p>
    <p>Pause agents, forms and automatic pulls, including mail and calendars. On Agents, leave <strong>Records coming in</strong> off where available. Do not make or use a move key. Stop existing move keys on <code>/agents/keys</code>. If you see <strong>Mail me a link</strong>, stop there. On 0.4.70 and 0.4.71 it fails before sending. Do not retry. Tell the maintainer if you cannot stop a key.</p>
    <p>These controls can still run. Wait for a release that lifts the hold. <a href="/moving-guide.html">How to check earlier moves</a></p>
  </div>;
}
