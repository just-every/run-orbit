import { publicProductConfig } from '../../../app/mounts/public-config';
import {readReviewSummary} from './review-line';
import {CaptureMailRule} from './capture-mail-rule';
import { useCallback, useEffect, useRef, useState } from 'react';
import './records.css';
import './capture-providers.css';
import './capture-setup.css';
import { OperatorState } from './operator-shell';
import { useOperatorResource } from './use-operator-resource';
import { CaptureSource } from './capture-source';
import type { CaptureSource as CaptureSourceRecord } from './capture-types';

interface Overview { unlinked: number; sources: CaptureSourceRecord[]; forward: { configured: boolean; available: boolean; address: string | null } }

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const icons = {
  mail: <svg viewBox="0 0 48 48" aria-hidden="true"><path {...stroke} d="M8 18h32v20H8zM8 18l16 12 16-12M24 6v6M15 9l3 4M33 9l-3 4" /></svg>,
  calendar: <svg viewBox="0 0 24 24" aria-hidden="true"><path {...stroke} d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" /></svg>,
  google: <img src="/capture/google.svg" alt="" aria-hidden="true" />,
  microsoft: <img src="/capture/microsoft.svg" alt="" aria-hidden="true" />,
  files: <svg viewBox="0 0 24 24" aria-hidden="true"><path {...stroke} d="M8 7V3h8l4 4v11h-4M16 3v4h4M4 7h8l4 4v10H4zM12 7v4h4" /></svg>,
};
const ways = [
  { href: '/app/settings/capture/connect/calendar', icon: icons.calendar, title: 'Calendar link', text: 'Private iCal feeds from Google, Outlook and Apple calendars.' },
  { href: '/app/settings/capture/connect/google', icon: icons.google, title: 'Google account', text: 'Gmail labels and Google calendars.' },
  { href: '/app/settings/capture/connect/microsoft', icon: icons.microsoft, title: 'Microsoft account', text: 'Outlook folders and Microsoft calendars.' },
  { href: '/app/settings/capture/connect/files', icon: icons.files, title: 'Mail and calendar files', text: 'File formats include .eml, mbox and .ics.' },
];

function OtherWays({ title, skip }: { title: string; skip?: string }) {
  return <section className="capture-ways-list" aria-labelledby="capture-other-ways">
    <h3 id="capture-other-ways">{title}</h3>
    <ul>{ways.filter((way) => way.href !== skip).map((way) => <li key={way.href}>
      <span className="capture-ways-list__icon">{way.icon}</span><h3>{way.title}</h3><p>{way.text}</p>
      <a href={way.href} aria-label={`Set up ${way.title.toLowerCase()}`}>Set up <span aria-hidden="true">→</span></a>
    </li>)}</ul>
  </section>;
}

/** The empty page: one primary action, the Orbit address, and quieter alternatives. */
function Start({ forward }: { forward: Overview['forward'] }) {
  const ready = forward.configured && forward.available;
  return <>
    <section className="capture-start" aria-labelledby="capture-start-heading">
      <span className="capture-start__icon">{icons.mail}</span>
      <div className="capture-start__main">
        <h3 id="capture-start-heading">Your {publicProductConfig.name} address</h3>
        <p>Leave forwarding off. A captured message gives no permission to send.</p>
        {ready ? <form method="post" action="/api/v1/capture/forward"><button className="orbit-button orbit-button--primary capture-start__button" type="submit">Create my {publicProductConfig.name} address</button></form>
          : <a className="orbit-button orbit-button--primary capture-start__button" href="/app/settings/capture/connect/address">Get my {publicProductConfig.name} address</a>}
        {ready ? null : <p className="capture-note">Receiving mail requires Orbit hosted on Cloudflare with a domain of your own.</p>}
      </div>
      <ol className="capture-start__hints">
        <li><span aria-hidden="true">1</span>Keep intake paused</li>
        <li><span aria-hidden="true">2</span>Check earlier replies and stops</li>
        <li><span aria-hidden="true">3</span>Leave approvals paused</li>
      </ol>
    </section>
    <OtherWays title="For a future connection only" />
  </>;
}

function Daily({ data, onChanged, focus }: { data: Overview; onChanged: () => void; focus: string }) {
  const hasAddress = data.sources.some((source) => source.adapter === 'forward' && source.state !== 'disconnected');
  useEffect(() => {
    if (!focus) return;
    const card = document.getElementById(`capture-source-${focus}`);
    card?.scrollIntoView({ block: 'center' });
    card?.focus({ preventScroll: true });
  }, [focus]);
  return <>
    <section className="capture-sources-section" aria-labelledby="capture-sources">
      <h3 id="capture-sources">Connected</h3>
      {data.sources.map((source) => <CaptureSource key={source.id} source={source} onChanged={onChanged} receivesMail={data.forward.configured && data.forward.available} />)}
    </section>
    {!hasAddress ? <section className="capture-ways-list" aria-labelledby="capture-address-way"><h3 id="capture-address-way">Add your {publicProductConfig.name} address</h3><ul><li>
      <span className="capture-ways-list__icon">{icons.mail}</span><h3>{publicProductConfig.name} address</h3><p>Do not Bcc or forward customer mail to this address.</p>
      <a href="/app/settings/capture/connect/address" aria-label={`Set up your ${publicProductConfig.name} address`}>Set up <span aria-hidden="true">→</span></a></li></ul></section> : null}
    <OtherWays title="For a future connection only" />
  </>;
}

/** Settings › Capture › Mail and meetings: what Orbit reads and the ways to add more; then the rule for mail on a
 * contact with several open deals. What Orbit found waits on Review. */
export function CaptureSettings() {
  const load = useCallback(async () => {
    const [sources, forward, review] = await Promise.all([fetch('/api/v1/capture/sources', { credentials: 'same-origin' }), fetch('/api/v1/capture/forward', { credentials: 'same-origin' }), readReviewSummary()]);
    if (!sources.ok || !forward.ok) throw new Error('Capture could not load.');
    return { unlinked: review.events, sources: (await sources.json() as { sources: CaptureSourceRecord[] }).sources, forward: await forward.json() } as Overview;
  }, []);
  const overview = useOperatorResource('capture-overview', load);
  const reload = useRef(overview.reload);
  reload.current = overview.reload;
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [focus, setFocus] = useState('');
  // Setup forms return here with a short status in the address.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected'), saved = params.get('scopeSaved'), failure = params.get('error');
    if (!connected && !saved && !failure) return;
    if (connected) { setFocus(connected); setNotice('Connected. Orbit has read what it can; new items arrive on their own.'); }
    if (saved) { setFocus(saved); setNotice('Saved. Orbit reads only the labels, folders and calendars you chose, and checks for new mail every few minutes.'); }
    if (failure) setError(failure);
    reload.current();
    window.history.replaceState(null, '', '/app/settings/capture');
  }, []);
  const live = overview.data?.sources.filter((source) => source.state !== 'disconnected' || source.captured_count > 0) ?? [];
  return <>
    <section className="operator-surface settings-card capture-card" aria-labelledby="capture-mail-meetings">
      <h2 id="capture-mail-meetings">Mail and meetings</h2>
      <p className="settings-card__line"><strong>Pause automatic pulls, mail forwarding and calendar sync.</strong> Skip connections, uploads and rehearsals with customer data. Keep sending off and preserve every stop. Check existing history only. <a href="/moving-guide.html">Moving guide</a></p>
      {notice ? <OperatorState>{notice}</OperatorState> : null}
      {error ? <OperatorState kind="error">{error}</OperatorState> : null}
      {overview.loading ? <OperatorState>Loading Capture…</OperatorState> : null}
      {overview.error ? <OperatorState kind="error">{overview.error.message}</OperatorState> : null}
      {overview.data?.unlinked ? <p><a href="/app/review">Review {overview.data.unlinked} unlinked {overview.data.unlinked === 1 ? 'event' : 'events'}</a> waiting for a record.</p> : null}
      {overview.data ? live.length ? <Daily data={{ ...overview.data, sources: live }} onChanged={overview.reload} focus={focus} /> : <Start forward={overview.data.forward} /> : null}
    </section>
    {overview.data ? <CaptureMailRule/> : null}
  </>;
}
