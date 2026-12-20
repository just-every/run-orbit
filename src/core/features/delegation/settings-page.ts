import { publicProductConfig } from '../../app/mounts/public-config';
import {escapeHtml as esc,nativePage as page} from './native-page';
import {untilRevoked} from './lifetime';
import type {ListedRecord} from './listing';

/** What each capability lets an application do, in the words the owner reads before allowing it. */
export const scopeWords:Record<string,string>={'crm.graph.propose':'Propose cited job titles, deal close dates and decision-maker questions on the chosen account; a person reviews each change; follow only this application’s own proposal notices','crm.evidence.read':'Read the chosen records','crm.handoff.write':'Propose handoff tasks on the chosen opportunities, for a person to accept or dismiss'};
export const kindWords:Record<string,string>={'crm.opportunity':'Opportunity','crm.contact':'Contact','crm.company':'Company','crm.signal':'Signal','crm.handoff':'Handoff task'};
/** the workspace’s own callback, for an application with no callback page of its own: Orbit shows the access key instead. */
export const ownCallback=(origin:string)=>`${origin}/delegation/callback`;
export const day=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
export const recordList=(records:ListedRecord[],empty='None of the chosen records exists any more.')=>records.length?`<ul>${records.map(r=>`<li><span>${esc(Object.hasOwn(kindWords,r.kind)?kindWords[r.kind]:r.kind)}: ${esc(r.name)}</span> <small>${esc(r.target)}</small></li>`).join('')}</ul>`:`<p>${esc(empty)}</p>`;
export const scopeList=(scopes:string[])=>`<ul>${scopes.map(s=>`<li>${esc(Object.hasOwn(scopeWords,s)?scopeWords[s]:s)}</li>`).join('')}</ul>`;

const term=(stored:string)=>stored===untilRevoked?'until revoked':`until ${day(stored)}`;
export const expired=(stored:string)=>stored!==untilRevoked&&!(Date.parse(stored)>Date.now());
export function connectionSummary(id:string,person:string,grant:{expires_at:string;scopes_json:string},records:ListedRecord[]){
 const action=JSON.parse(grant.scopes_json).includes('crm.evidence.read')
  ?`can read ${records.length} ${records.length===1?'record':'records'}`
  :'has the actions listed below';
 return `<p class="lead" role="status">Test passed: ${esc(id)} ${action} as ${esc(person)}, ${esc(term(grant.expires_at))}.</p>`;
}

interface Client{id:string;redirect_uri:string;enabled:number}
interface Delegation{enabled:number;allowed:number;collected:number;id:string;client_id:string;person:string|null;expires_at:string;revoked_at:string|null;scopes_json:string;records:ListedRecord[]}

/** Settings → Access → Connected applications: what it is, whether you need it, and every step on this page. */
export function settingsPage(origin:string,clients:Client[],delegations:Delegation[]){
 const own=ownCallback(origin),name=esc(publicProductConfig.name);
 return page('Connected applications',`<p class="lead">A connected application is another program, for example your own Penny, that reads records you choose in ${name}, and can propose handoff tasks, on your behalf. It never gets your password, and it can never send or approve customer mail, invite people or change who signs in.</p>
<section><h2>Do you need this?</h2><p>Only when an application's setup asks you to connect ${name}. Today that is Penny's Learning, which reads chosen opportunities as evidence. If you use no such application, leave this page as it is: the workspace works fully without it.</p></section>
<section><h2>Step 1: Register the application</h2><form method="post" action="/delegation/clients">
<label for="client-id">Client identifier</label><p class="hint" id="client-id-hint">A short name for the application, using letters, numbers, - and _, for example <code>penny</code>. If the application's setup names one, use exactly that.</p><input id="client-id" name="id" required maxlength="100" pattern="[A-Za-z0-9_\\-]{1,100}" aria-describedby="client-id-hint">
<label for="callback">Exact callback URL</label><p class="hint" id="callback-hint">Where ${name} sends you back after you choose Allow. Use the address the application's setup gives you. If it gives none, as with Penny today, keep the workspace’s own address, <code>${esc(own)}</code>: ${name} then shows you the access key to paste into the application.</p><input id="callback" name="redirect_uri" type="url" required value="${esc(own)}" aria-describedby="callback-hint">
<label class="check"><input type="checkbox" name="allow_loopback" value="1">The application runs on this computer (its callback starts with http://localhost or http://127.0.0.1)</label>
<button>Register application</button></form></section>
<section><h2>Step 2: Connect it</h2><p>If you kept the workspace’s own callback, choose <strong>Connect</strong> beside the application below. Pick the records by name and choose Allow (confirming the emailed link if asked), and ${name} shows the access key with a test of what the application can now read. If the application has its own callback, start from the application instead; it opens the workspace’s consent page for you, and afterwards <strong>Check this connection</strong> below shows whether it works.</p></section>
<section><h2>Example: connecting Penny</h2><ol><li>Register client identifier <code>penny</code> with the workspace’s own callback, <code>${esc(own)}</code>.</li><li>Choose <strong>Connect</strong> beside penny. Search for the opportunities Penny should learn from, tick them, keep “Read the chosen records” and choose Continue.</li><li>Review the records and choose 30 days or Until revoked. Then choose <strong>Allow selected access</strong>. If ${name} says it emailed you, open the “Confirm it's you” email in this browser and choose Allow again.</li><li>${name} shows the access key once, the <code>orbit</code> section for Penny's <code>PENNY_LEARNING</code> setting, and a test listing the records Penny can read. Copy the section into Penny's deployment setting.</li></ol><p>The <a href="/docs/connected-applications">Connected applications guide</a> has the same steps and the calls an application makes.</p></section>
<h2>Applications</h2><p>You choose the records and actions before allowing access; you may be asked to confirm by email.</p>${clients.length?clients.map(x=>`<article><h3>${esc(x.id)}</h3><p>Callback: <code>${esc(x.redirect_uri)}</code> · ${x.enabled?'enabled':'disabled'}</p>${x.enabled&&x.redirect_uri===own?`<a class="button" href="/delegation/connect?client=${encodeURIComponent(x.id)}">Connect ${esc(x.id)}</a>`:''}${x.enabled?`<form method="post" action="/delegation/clients/${encodeURIComponent(x.id)}/disable"><button class="secondary">Disable application</button></form>`:''}</article>`).join(''):'<p>No application is registered yet.</p>'}
<h2>Delegations</h2><p>Revoke stops one grant immediately. To change the records or duration, revoke the old grant and connect again. Each new grant is separate.</p>${delegations.length?delegations.map(x=>`<article><h3>${esc(x.client_id)}</h3><p>Acts as ${esc(x.person??'a removed person')} · ${x.revoked_at?`revoked ${esc(day(x.revoked_at))}`:expired(x.expires_at)?'expired':!x.allowed?'granting person no longer has access':!x.enabled?'application disabled':!x.collected?'access key not collected':`active ${esc(term(x.expires_at))}`}</p><h4>It may</h4>${scopeList(JSON.parse(x.scopes_json))}<h4>Chosen records</h4>${recordList(x.records)}<a class="button secondary" href="/delegation/grants/${esc(x.id)}/check">Check this connection</a>${x.revoked_at?'':`<form method="post" action="/delegation/grants/${esc(x.id)}/revoke"><button class="secondary">Revoke</button></form>`}</article>`).join(''):'<p>No application has been allowed yet.</p>'}`);
}

/** The consent page: who asks, as whom, for which records by name, and what it may do. */
export function consentPage(clientId:string,origin:string,person:string,scopes:string[],records:ListedRecord[],hidden:Record<string,string>,message?:string){
 return page('Allow this application?',`${message?`<p role="alert">${esc(message)}</p>`:''}
<p class="lead"><strong>${esc(clientId)}</strong> (at ${esc(origin)}) asks to act as ${esc(person)} in ${esc(publicProductConfig.name)}.</p>
<p>It can never send or approve customer mail or activate an account.</p>
<h2>It may</h2>${scopeList(scopes)}
${scopes.includes('crm.evidence.read')&&records.some(r=>r.kind==='crm.opportunity'||r.kind==='crm.handoff')?'<p>Select each related contact, company, signal and handoff separately to share it. New links never add records to this selection.</p>':''}
<h2>Chosen records (${records.length})</h2>${recordList(records)}
<form method="post" action="/delegation/authorize">
${Object.entries(hidden).map(([k,v])=>`<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}
<label for="duration">How long may ${esc(clientId)} have access?</label>
<select id="duration" name="duration" required aria-describedby="duration-hint">
<option value="30-days" selected>30 days</option>
<option value="${untilRevoked}">Until revoked</option>
</select>
<p id="duration-hint">Until revoked has no expiry date. Stop either choice at any time in Settings › Team › Connected applications. This creates a separate grant and leaves previous grants unchanged.</p>
<p>If you signed in more than 10 minutes ago, ${esc(publicProductConfig.name)} first emails you a “Confirm it's you” link to open in this browser.</p>
<button>Allow selected access</button></form><a href="/delegation/settings">Cancel</a>`);
}
