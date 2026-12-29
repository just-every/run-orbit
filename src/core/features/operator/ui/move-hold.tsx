import './move-hold.css';

/** Show the checks before file selection, which can itself start a preview. */
export function MoveHold() {
  return <div className="move-hold" role="note" aria-label="Before loading or sending">
    <p><strong>No prior erasures?</strong> You can load lists. Respect every stop and check permission before deciding when to send.</p>
    <p><strong>Anyone erased?</strong> Before preview or load, exclude them at source, including earlier addresses, new IDs and linked rows. Pause forms, pulls and any intake you cannot screen.</p>
    <p><strong>Updated from 0.4.68 or earlier?</strong> Before sending, check stops once against originals, including import undo, earlier send logs, former and alternate addresses and every sender.</p>
    <p><strong>Temporary then permanent return on one message?</strong> Even without erasures, check the contact’s <strong>Do not contact</strong> status and every sender. Orbit 0.4.72 can say <code>stopped: true</code> without stopping the contact. Keep affected or uncertain people paused. Never retry or switch channels. <a href="/moving-guide.html">Moving guide</a></p>
  </div>;
}
