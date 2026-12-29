import { workStatus } from './activity.ts'
import type { AuditRow } from './audit.ts'
import { connectionName, onlyThisComputer } from './own-key-connection.ts'
import { ownKeyScript } from './own-key-script.ts'
import { accessWords, confirmed, KEY_DAYS, KEY_NAME_LENGTH, offeredScopes, OWN_KEYS_API, OWN_KEYS_PAGE, ownKeys, type KeyAccess, type KeyState } from './own-keys.ts'
import { action, escape, openFromBusiness, shell, time, zone } from './page-frame.ts'
import { actionName, answersOf, className, policyAnswer, withAsks } from './page-words.ts'
import { businessRole } from './people.ts'
import { personProven } from './person-proof.ts'
import type { ClassId } from './policy/catalogue.ts'
import { policyRefusal, policyState } from './policy-store.ts'
import { expected, stillAsks } from './standing.ts'
import type { Person, PolicyState, Runtime, ToolDefinition } from './types.ts'

type OwnKey = Awaited<ReturnType<typeof ownKeys>>[number]
const TITLE = 'Your own agent'
const stateWords: Record<KeyState, string> = {
  active: 'Can call', stopped: 'Stopped', expired: 'Ended: its end date passed',
  access_ended: 'Ended: the access of the person who made it changed', not_offered: 'Ended: this app no longer offers this access',
}

const waitWords = {
  agents_paused: 'Agents are paused, so no key can call until you resume them.',
  policy_unavailable: 'The Business policy expired, so no key can call until the Business sends a new one.',
  policy_unset: 'The agent policy is not complete, so some calls are refused.',
}

/** What a key that has not ended can do now. A pause and the agent policy decide that too. Only a refusal that no fact of a call
 * can lift counts: a rule with a limit or for some customers may still let one through. */
function activeWords(rt: Runtime, state: PolicyState, key: OwnKey): string {
  if (state.revoked.agents.includes(key.agent)) return 'The Business revoked this agent'
  const refusal = policyRefusal(rt, state, []), agent = { id: key.agent, name: key.name }
  if (refusal) return refusal.code === 'agents_paused' ? 'Cannot call while agents are paused' : 'Cannot call: the Business policy expired'
  const depends = (cls: ClassId) => state.document!.rules.some(rule => (rule.class === cls || rule.class === '*') && rule.do !== 'blocked' && rule.specialist === undefined
    && (rule.seed ?? rt.options.seed) === rt.options.seed && (rule.agent ?? key.agent) === key.agent && (['counterparty', 'direction', 'max', 'max_per_day'] as const).some(field => rule[field] !== undefined))
  const refused = (cls: ClassId) => { const { result } = expected(rt, state, [cls], agent); return result === 'unset' || result === 'blocked' && !depends(cls) }
  const scopes = offeredScopes(rt.options.ownKeys!, key.access).filter(scope => key.scopes.includes(scope))
  const opened = [...rt.tools.filter(tool => tool.exposure !== 'invoke'), ...rt.options.resources ?? []].filter(({ scope }) => scope !== undefined && scopes.includes(scope))
  const open = opened.filter(({ classes }) => !classes.some(refused))
  return open.length === opened.length ? stateWords.active : open.length ? 'Can call, but the agent policy refuses some of what it opens' : 'Cannot call: the agent policy refuses all it opens'
}

/** What each choice opens, and what the agent policy says today about every action that changes something. */
async function opens(rt: Runtime, state: PolicyState, access: KeyAccess): Promise<string> {
  const scopes = offeredScopes(rt.options.ownKeys!, access)
  const tools = rt.tools.filter(tool => tool.exposure !== 'invoke' && scopes.includes(tool.scope))
  // The make form always starts a new agent, so a rule for one agent says nothing about it.
  const document = state.document && { ...state.document, rules: state.document.rules.filter(rule => rule.agent === undefined) }
  // What only `ask` opens is there to ask for, until a rule of the owner's names what leaves the company and lets it go.
  const lets = !!document?.rules.some(rule => rule.class === 'external') && policyAnswer(document, 'external', rt.options.seed, new Map(), answersOf(rt)).startsWith('Allow')
  const asked = (tool: ToolDefinition) => !lets && rt.options.ownKeys!.ask?.includes(tool.scope)
  const said = (tool: ToolDefinition) => tool.classes.map(cls => ({ cls, text: document ? policyAnswer(document, cls, rt.options.seed, new Map(), answersOf(rt)) : 'Not answered' }))
  // One answer stands alone. Where a tool does several kinds of action with different answers, each is named with its kind.
  const answer = (said: { cls: ClassId; text: string }[]) => said.every(({ text }) => text === said[0]!.text) ? said[0]!.text
    : said.map(({ cls, text }) => `${className(cls)}: ${text.replace(/\.$/, '')}`).join('. ')
  const lines = await Promise.all(tools.map(async tool => tool.readOnly ? { title: tool.title } : asked(tool) ? { title: `${tool.title}: waits for your yes each time` }
    : { title: tool.title, texts: said(tool), asks: await stillAsks(rt, state, [tool]) }))
  // One call can be of one kind only, so an action that asks for one of its kinds can still run without asking for another.
  const unasked = lines.flatMap(({ title, texts, asks }) => !texts || asks.first || asks.each || !texts.some(({ text }) => text.startsWith('Allow')) ? []
    : title + (texts.some(({ text }) => text.startsWith('Ask')) ? ' (may ask)' : texts.some(({ text }) => !text.startsWith('Allow') || text.endsWith('.')) ? ' (not in every case)' : ''))
  return `${unasked.length ? `<div data-own-key-unasked><p class="meta">Your policy now allows these without asking you:</p><ul class="items">${unasked.map(title => `<li>${escape(title)}</li>`).join('')}</ul></div>` : ''}<details><summary>What this opens</summary><ul class="items">${lines.map(({ title, texts, asks }) => `<li>${escape(title)}${texts ? `: ${escape(withAsks(answer(texts), asks))}` : ''}</li>`).join('')}</ul></details>`
}

async function makeForm(rt: Runtime, state: PolicyState): Promise<string> {
  const opened = Object.fromEntries(await Promise.all((['look', 'work', 'ask'] as const).map(async access => [access, await opens(rt, state, access)]))) as Record<KeyAccess, string>
  const own = (access: KeyAccess) => { const said = rt.options.ownKeys!.words?.[access]; return said ? `<p class="meta" data-own-key-words="${access}">${escape(said)}</p>` : '' }
  const choice = (access: KeyAccess, help: string) => `<label class="choice"><input type="radio" name="access" value="${access}"${access === 'look' ? ' checked' : ''} aria-describedby="access-${access}"> ${accessWords[access]}</label><div id="access-${access}"><p class="meta">${help}</p>${own(access)}</div>${opened[access]}`
  return `<section aria-labelledby="make-title" data-own-key-make><h2 id="make-title">Make a key for a new agent</h2>
<p>Even with the same name, a new agent has its own identity. To keep an agent and its rules, use <strong>Replace key</strong> under Keys before its end date.</p><form action="${OWN_KEYS_API}" method="post" data-own-key-form>
<div class="field"><label for="key-name">Name of the agent</label><p id="key-name-help" class="meta">You see this name beside everything it does.</p><input id="key-name" name="name" required maxlength="${KEY_NAME_LENGTH}" autocomplete="off" aria-describedby="key-name-help"></div>
<fieldset class="field"><legend>What may it do?</legend>${choice('look', 'It reads. It cannot change anything.')}${offeredScopes(rt.options.ownKeys!, 'work').length ? choice('work', 'It also makes changes. Your <a href="/agents#policy-title">agent policy</a> decides which of them wait for your yes. A key never gives that yes.') : ''}${offeredScopes(rt.options.ownKeys!, 'ask').length ? choice('ask', 'It also writes answers to customers. Each one waits for your own yes, unless your <a href="/agents#policy-title">agent policy</a> has a rule that lets answers go.') : ''}</fieldset>
<div class="field"><label for="key-days">How long does it work?</label><select id="key-days" name="days">${KEY_DAYS.map(days => `<option value="${days}"${days === 30 ? ' selected' : ''}>${days} days</option>`).join('')}</select></div>
<p class="field"><button type="submit">Make key</button></p></form></section>`
}

/** Available again after the one-time setup, even if all keys have ended. */
function clientHelp(rt: Runtime): string {
  return `<details data-own-key-help><summary>How to check a saved entry</summary><div class="notice">
<p>This app cannot see your settings. An entry may use just <code>${escape(rt.options.seed)}</code>, a custom name or an earlier suggestion. Even a matching name and address can belong to another agent.</p>
<p>Privately check the profile, scope and saved name against your setup notes for this address.</p>
<pre>${escape(rt.options.origin)}/mcp</pre>
<p>Compare the key ID if recorded. Check who made the key, when, its access and its last action. Never print or share keys, headers, settings or shell history.</p>
<p>Leave uncertain entries alone. Removing an entry only changes that client. Once the old key has ended, use its confirmed saved name in place of <code>NAME</code>.</p>
<ul class="items"><li><strong>Claude Code</strong> · For a user entry, run <code>claude mcp remove --scope user NAME</code>.</li>
<li><strong>Codex</strong> · Remove only the old <code>[mcp_servers.NAME]</code> section from the right private configuration and restart Codex.</li></ul></div></details>`
}

/** Filled by the page script from the one answer that carries the key. The server never writes it into a page. */
function handOver(rt: Runtime): string {
  const part = (id: string, label: string, help = '') => `<div class="field"><h3 id="${id}-label">${label}</h3>${help ? `<p class="meta">${help}</p>` : ''}<pre id="${id}" class="words" tabindex="0" role="region" aria-labelledby="${id}-label"></pre><button type="button" class="secondary" data-copy="${id}" aria-describedby="${id}-label">Copy</button></div>`
  const claude = 'Run the whole block below in Bash or zsh. Wait for “Paste key (hidden)”, then copy the <strong>Key</strong> above, paste it there and press Enter. Nothing shows as you paste. Never paste the key at a shell prompt.'
  return `<section aria-labelledby="made-title" data-own-key-made hidden><h2 id="made-title" tabindex="-1">Your key is ready</h2>
<p><strong>This key is shown only this once.</strong> Give it to your agent now. Whoever holds it can do what it opens, so keep it out of chats and shared files.</p>
<p data-key-ends></p>
<p class="id">Key ID <code id="key-id"></code></p>
<p class="notice" hidden data-replaced>Same agent and rules. The previous key has stopped.<br>Previous key ID <code id="replaced-id"></code><br>Update each client that used it. Leave any entry you cannot identify alone.</p>
<p>Suggested entry name <code id="key-connection"></code></p>
<p class="meta">The blocks below use this name. Check it is free before adding it. Never overwrite an existing entry. Privately note the key ID, address, client, profile and name you use.</p>
${clientHelp(rt)}
${onlyThisComputer(rt.options.origin) ? '<p class="notice" data-this-computer>This address works only on this computer, while the app is running. Your agent must run here too.</p>' : ''}
${part('key-address', 'Address')}${part('key-token', 'Key', 'The agent sends it as a bearer token.')}
${part('key-claude-code', 'Claude Code', claude)}
<p>Claude Code saves the key in plain text in your user settings. If it cannot read JSON from standard input, update Claude Code and run the block again.</p>
${part('key-codex', 'Codex', 'This block contains the key. Add it to your private <code>~/.codex/config.toml</code> and restart Codex.')}
<p>Check the new entry in your client. Keep settings, backups and your clipboard private.</p>
<p class="meta">Leaving hides the key. If you lose it, replace the active key again. To end the agent’s access, use Stop under Keys.</p>
<p class="field"><button type="button" data-own-key-done>Return to Keys</button></p></section>`
}

function replaceForm(key: OwnKey): string {
  const id = escape(key.id)
  return `<details><summary aria-label="Replace key for ${escape(key.name)} (key ID ${id})">Replace key</summary>
<p>Replacing this key stops it immediately in every client. The agent keeps its rules and pending requests. You’ll need to set up the new key yourself.</p>
<form action="${OWN_KEYS_API}" method="post" data-own-key-replace="${id}">
<label for="days-${id}">How long should the new key work from now?</label>
<select id="days-${id}" name="days" required><option value="">Choose a duration</option>${KEY_DAYS.map(days => `<option value="${days}">${days} days</option>`).join('')}</select>
<p class="field"><button type="submit">Replace key now</button></p></form></details>`
}

function keyItem(rt: Runtime, state: PolicyState, key: OwnKey, person: Person, proven: boolean): string {
  const row: AuditRow | null = key.last && JSON.parse(key.last.row)
  const link = row?.approval ? `<a href="/agents/approvals/${escape(encodeURIComponent(row.approval.id))}">${escape(actionName(rt, row.tool, row.resource))}</a>` : row && escape(actionName(rt, row.tool, row.resource))
  const mine = key.made_by.id === person.id, maker = mine ? 'you' : escape(key.made_by.name ?? 'someone no longer here')
  const live = key.state === 'active' || key.state === 'access_ended' || key.state === 'not_offered'
  const id = escape(key.id)
  const replace = proven && mine && key.state === 'active' && !state.revoked.agents.includes(key.agent)
  const status = key.replaced ? 'Replaced' : key.state === 'active' ? activeWords(rt, state, key) : stateWords[key.state]
  return `<li data-own-key="${id}" data-own-key-state="${key.state}"><div class="heading"><p class="row-title">${escape(key.name)} <span class="tag">${accessWords[key.access]}</span></p>
${live ? action(`/agents/api/agents/${encodeURIComponent(key.agent)}/revoke`, 'Stop', `class="secondary" data-own-key-stop aria-label="Stop ${escape(key.name)} (key ID ${id})"`) : ''}</div>
<p class="meta" data-own-key-now>${status}${key.stopped_at ? ` ${time(key.stopped_at)}` : ''} · made by ${maker} ${time(key.made_at)}${key.state === 'stopped' ? '' : ` · end date ${time(key.ends_at)}`}</p>
<p class="meta">Suggested entry name <code>${escape(connectionName(rt.options.seed, key.id))}</code></p>
<p class="id">Key ID <code>${id}</code></p>
${key.replaces ? `<p class="id">Replaces key ID <code>${escape(key.replaces)}</code></p>` : ''}
${key.replaced ? '' : `<p class="meta" data-own-key-used>${key.last_used_at ? `Agent last active ${time(key.last_used_at)}` : 'Not used yet'}</p>`}
${row && link ? `<p data-own-key-last>Last action with this key · ${link} <span class="meta">· ${escape(workStatus(rt, key.last!, row))} · ${time(row.at)}</span></p>` : ''}
${replace ? replaceForm(key) : ''}</li>`
}

function keyList(rt: Runtime, state: PolicyState, keys: OwnKey[], person: Person, proven: boolean): string {
  const items = (list: OwnKey[]) => `<ul class="stack">${list.map(key => keyItem(rt, state, key, person, proven)).join('')}</ul>`
  const active = keys.filter(key => key.state === 'active'), ended = keys.filter(key => key.state !== 'active')
  return `<section aria-labelledby="keys-title" data-own-key-list><h2 id="keys-title">Keys</h2>
${keys.length ? `<p>Confirm the agent before you act. A suggested name may differ from the entry saved in Claude Code or Codex.</p>
<p class="meta"><strong>Stop</strong> ends that agent’s access and closes its pending requests, even if you can’t find its entry. To keep the agent, replace its active key before it expires.</p>
${active.some(key => key.replaces) ? '<p class="meta">Lost a replacement? Follow <strong>Replaces key ID</strong> from the old ID to the active key and replace it again. A client may still store an earlier key.</p>' : ''}
${clientHelp(rt)}` : ''}
${active.length ? items(active) : '<p class="muted">No key works now.</p>'}
${ended.length ? `<details data-own-keys-ended><summary>Ended keys: ${ended.length}</summary>${items(ended)}</details>` : ''}</section>`
}

/** A key outlives the session that makes it, so its owner confirms first. The mailed link brings them back here. */
const confirmFirst = (beside: { href: string; label: string } | null) => `<section aria-labelledby="confirm-title" data-own-key-confirm><h2 id="confirm-title">To make a key, confirm it is you</h2><p>Open the link we mail you in this browser${beside ? ', or, without mail, sign in again here' : ''}. It brings you back here, and you can make keys for 10 minutes.</p><div class="actions"><form method="post" action="/auth/step-up"><input type="hidden" name="action" value="credentials:mint"><input type="hidden" name="returnTo" value="${OWN_KEYS_PAGE}"><button type="submit">Mail me a link</button></form>${beside ? `<a class="button secondary" data-own-key-confirm-beside href="${escape(beside.href)}">${escape(beside.label)}</a>` : ''}</div></section>`

/** GET /agents/keys: the owner lets an agent in, sees what it did last and stops it. */
export async function ownKeysPage(rt: Runtime, request: Request, person: Person): Promise<Response> {
  if (businessRole(rt.options.people, person) !== 'owner') return shell(rt, TITLE, `<h1>${TITLE}</h1><p>Only an owner can let an agent in.</p><a href="/agents">Open Agents</a>`, 403)
  const [state, keys, shown, now] = await Promise.all([policyState(rt), ownKeys(rt), personProven(rt, request), confirmed(rt, request)])
  const proven = shown && now
  const refusal = policyRefusal(rt, state)
  const waits = refusal && `<p class="notice" data-own-keys-wait="${refusal.code}">${waitWords[refusal.code]} <a href="/agents">Open Agents</a></p>`
  const list = keyList(rt, state, keys, person, proven)
  const make = proven ? await makeForm(rt, state) : shown ? confirmFirst(await rt.options.people.provenWithoutMail?.(request, OWN_KEYS_PAGE) ?? null) : openFromBusiness(rt, 'make or replace a key')
  return shell(rt, TITLE, `<h1>${TITLE}</h1><p class="lead">Give an agent you run, such as Claude Code or Codex, its own key. It works under your agent policy.</p>${waits ?? ''}${proven ? handOver(rt) : ''}${proven && keys.length ? list + make : make + list}<p><a href="/agents">Open Agents</a></p>${zone}`, 200, false, proven ? ownKeyScript : '')
}
