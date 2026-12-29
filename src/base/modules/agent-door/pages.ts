import type { waitingNotice } from './request-reads.ts'
import { pendingRetirement } from './retired-refs.ts'
import { retirementNotice } from './page-words.ts'
import { approvalDoor, approvalQueue, DECLINE_REASON_LENGTH, undecidedBy, type approvalView } from './approvals.ts'
import { businessRole, matchingRefs } from './people.ts'
import { policyState, publicState, unanswered, declaredClasses, setupUrl } from './policy-store.ts'
import { askTerms, firstPolicy, formAnswer, formShows, restRules, type FormAnswer } from './policy-form.ts'
import { CATALOGUE, type ClassId } from './policy/catalogue.ts'
import { SCHEMA } from './policy/document.ts'
import { queueCursor, type Queue } from './queue.ts'
import { reviewQueue, type reviewView } from './reviews.ts'
import type { ApprovalDisplaySummary, ClassAndFacts, Person, PolicyState, Runtime, WaitingWork } from './types.ts'
import { action, escape, openFromBusiness, shell, time, zone } from './page-frame.ts'
import { visibleJson } from './visible-text.ts'
import { installerGrants } from './installer-grants.ts'
import { isOwnKeyAgent, OWN_KEYS_PAGE } from './own-keys.ts'
import { ownKeysPage } from './own-keys-page.ts'
import { actionName, amountText, answers, answersOf, approvalScope, approvalStatus, approverNames, businessPerson, classHelp, className, decisionName, factsSentence, isIdentifier, knownReason, mayBeWords, measureText, moneyDisplay, notKept, policyAnswer, askingAnswers, standingOver, standingScope, shownLabel, withAsks, words, type MoneyDisplay } from './page-words.ts'
import { recentActivity } from './activity.ts'
import { activity, ACTIVITY_PAGE, activityPage } from './activity-page.ts'
import { REPLAY_WINDOW_MS } from './erasure.ts'
import { alongside, overtaken, unclearBefore } from './waiting.ts'
import { attribution, itemNames, uriOf } from './item-names.ts'
import { elsewherePage, seesRequests, waitingElsewhere } from './elsewhere.ts'
import { expected, kindTool, offersStanding, stillAsks, type yesEffect } from './standing.ts'
import { standingDoor, type standingView } from './standing-wire.ts'
import { asksForOpen } from './person-proof.ts'
import { importSection } from './import-switch.ts'
import { linkEnded } from './pairing.ts'
import { ownAiHeld } from './own-ai.ts'

type Approval = ReturnType<typeof approvalView> & Partial<Awaited<ReturnType<typeof yesEffect>>> & Awaited<ReturnType<typeof waitingNotice>> & { ran_at?: string; only_closes?: true }
type Standing = Awaited<ReturnType<typeof standingView>>
type Review = ReturnType<typeof reviewView>
interface Count { class: string; decision: string; count: number }
const pretty = (value: unknown) => escape(visibleJson(JSON.stringify(value, null, 2) ?? ''))
const segment = (value: string) => escape(encodeURIComponent(value))
const empty = (text: string) => `<p class="muted">${escape(text)}</p>`

/** Arguments as a field table: words for keys, ids small, never JSON. */
function fieldValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.some(item => item !== null && typeof item === 'object') ? `<ul>${value.map(item => `<li>${fieldValue(item)}</li>`).join('')}</ul>` : escape(value.map(item => typeof item === 'boolean' ? item ? 'Yes' : 'No' : String(item)).join(', ')) || 'None'
  if (typeof value === 'object') return fields(value as Record<string, unknown>)
  return escape(value)
}
function fields(record: Record<string, unknown>): string {
  const entries = Object.entries(record)
  return entries.length ? `<dl class="fields">${entries.map(([key, value]) => `<div${isIdentifier(key) ? ' class="id"' : ''}><dt>${escape(words(key))}</dt><dd>${fieldValue(value)}</dd></div>`).join('')}</dl>` : '<p>None</p>'
}

/** `compared` is what the policy counts for this act. It follows the exact amount, and stands first where the tool names none. */
function actionSummary(summary: ApprovalDisplaySummary | undefined, display?: MoneyDisplay, compared = ''): string {
  if (summary && 'amount' in summary && summary.amount) return summaryLines(summary, display, compared)
  return compared + summaryLines(summary, display)
}
function summaryLines(summary: ApprovalDisplaySummary | undefined, display?: MoneyDisplay, compared = ''): string {
  if (!summary) return '<p data-approval-summary class="muted">No details were recorded.</p>'
  const native = summary.nativeTarget
  const record = (id?: string) => native && native.id !== id ? `<p class="id">${escape(words(native.kind))} ${escape(native.id)}</p>` : ''
  if ('arguments' in summary) return `<div data-approval-summary>${fields(summary.arguments)}${record()}</div>`
  if ('uri' in summary) return `<div data-approval-summary><p class="id">${escape(summary.uri)}</p>${record()}</div>`
  // Only what the tool names as `text` stands first, as the words that go out. Every item keeps its place among the facts,
  // whole and with its line breaks, beside the record it is about.
  const { target, text, items = [] } = summary, lines = text === undefined ? [] : [`<div class="words" data-approval-words>${escape(text)}</div>`]
  if (target?.name || target?.email) lines.push(`<p class="target">${escape(target.name ?? target.email)}${target.name && target.email ? ` <span class="meta">${escape(target.email)}</span>` : ''}</p>`)
  // A name can hold a comma, so several recipients stand one to a line, all of them.
  const recipients = summary.recipients ?? []
  if (recipients.length > 1) lines.push(`<p>To:</p><ul class="items" data-recipients>${recipients.map(recipient => `<li>${escape(recipient)}</li>`).join('')}</ul>`)
  else if (recipients.length && recipients[0] !== target?.email) lines.push(`<p>To ${escape(recipients[0])}</p>`)
  if (summary.amount) lines.push(`<p>Amount: ${escape(amountText(summary.amount.value, summary.amount.currency, display?.summary))}</p>${compared}`)
  if (summary.payee) lines.push(`<p>Payee: ${escape(summary.payee)}</p>`)
  if (summary.role) lines.push(`<p>Role: ${escape(summary.role)}</p>`)
  if (items.length) lines.push(`<ul class="items">${items.map(item => `<li>${mayBeWords(summary, item) ? `<div class="words" data-approval-item>${escape(item)}</div>` : escape(shownLabel(item, summary))}</li>`).join('')}</ul>`)
  // Words tell a person which request this is. Without them its id does.
  if (target?.id && text === undefined) lines.push(`<p class="id">ID ${escape(target.id)}</p>`)
  if (summary.withheld) lines.push(`<p class="muted" data-approval-withheld>${escape(notKept(summary.withheld))}</p>`)
  return `<div data-approval-summary>${lines.join('')}${text === undefined ? record(target?.id) : ''}</div>`
}

/** Everything the summary above left out of a request's labels, for whoever has to look a record up. */
function references(summary: ApprovalDisplaySummary | undefined): string {
  if (!summary || !('target' in summary || 'items' in summary || 'text' in summary)) return ''
  const { text, items = [], nativeTarget: native } = summary, worded = text !== undefined
  const ids = [...(worded && summary.target?.id ? [`ID ${summary.target.id}`] : []), ...(worded && native && native.id !== summary.target?.id ? [`${words(native.kind)} ${native.id}`] : []),
    ...items.filter(item => shownLabel(item, summary) !== item)]
  return ids.length ? `<div class="id"><dt>Record IDs</dt><dd>${ids.map(escape).join('<br>')}</dd></div>` : ''
}

/** What allowing says where the app still asks while no rule names this kind, or undefined where it asks nothing more. */
const stillHeld = (rt: Runtime, cls: ClassId) => rt.options.companyPolicy?.unnamed?.[cls] ?? (cls === 'external' && offersStanding(rt) ? askingAnswers.unnamed : undefined)
/** The answers one question offers. A rule that names a kind also ends what the app still asks about it, so there allowing
 * is two answers. Elsewhere it is one: it stays unnamed until the owner changes it, and for customer sends also after. */
function offeredAnswers(rt: Runtime, cls: ClassId, current?: FormAnswer): [FormAnswer, string][] {
  const { autonomous, review, approval, blocked } = answers, rest: [FormAnswer, string][] = [['approval', approval], ['blocked', blocked]], held = stillHeld(rt, cls)
  if (held) return [['unnamed', held], ['autonomous', askingAnswers.autonomous], ['review', askingAnswers.review], ...rest]
  return [[current === 'unnamed' || cls === 'external' && current !== 'autonomous' ? 'unnamed' : 'autonomous', autonomous], ['review', review], ...rest]
}
/** `now` is said where the saved policy does more than the answer alone tells. */
const choice = (cls: ClassId, offered: [FormAnswer, string][], current?: FormAnswer, now?: string, warned = '') => `<div class="field" data-policy-question="${cls}"><label for="choice-${cls}">${escape(className(cls))}</label><p id="help-${cls}" class="meta">${escape(classHelp(cls))}</p>${now ? `<p class="meta" data-policy-now>Now: ${escape(now)}</p>` : ''}${warned}<select id="choice-${cls}" data-policy-class="${cls}" data-policy-was="${current ?? ''}" aria-describedby="help-${cls}" aria-errormessage="error-${cls}"><option value="">Choose…</option>${offered.map(([value, label]) => `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`).join('')}</select><p id="error-${cls}" class="field-error" hidden>Choose an answer.</p></div>`
const paidAI = '<fieldset class="field" data-paid-ai aria-describedby="error-paid-ai"><legend>Can agents use paid AI?</legend><label class="choice"><input type="radio" name="paidAI" value="no" checked> No</label><label class="choice"><input type="radio" name="paidAI" value="yes"> Yes</label><p id="error-paid-ai" class="field-error" hidden></p></fieldset>'

/** What leaves the company at once when that is allowed: the actions of which neither the door nor the app holds the first. */
const sendsAtOnce = (rt: Runtime, state: PolicyState) => rt.options.companyPolicy?.unnamed?.external ? []
  : rt.tools.filter(tool => tool.classes.includes('external') && !tool.readOnly && !tool.standing && expected(rt, state, tool.classes).result === 'autonomous').map(tool => tool.title)
/** Said on the first form in place of an answer: a save that nobody looked at must not be the yes to these. */
const notChosen = (titles: string[]) => `<p class="meta" data-not-chosen>You have not answered this yet. Until you do, and with Allow, your agent does these without asking you, the first time too: ${escape(titles.join(', '))}.</p>`

/** Said where such a rule is saved, if the owner's own keys can write to customers. */
const sendsUnasked = (rule: string) => `<p class="meta" data-sends-unasked>${rule}, your own agent answers your customers by itself, and nobody reads the answer first. Only a rule that you save here can let answers go. Your Business cannot.</p>`

/** What the policy lets agents do in each class, with the cases it answers otherwise and where the door still asks. */
async function policyLines(rt: Runtime, state: PolicyState): Promise<Map<ClassId, string>> {
  const { document } = state, missing = unanswered(rt, state)
  if (!document) return new Map()
  const ids = [...new Set(document.rules.flatMap(rule => rule.agent ?? []))]
  const agents = new Map(ids.length ? (await rt.options.db.prepare('SELECT id,name FROM agent_door_agents WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all<{ id: string; name: string }>()).results.map(agent => [agent.id, agent.name]) : [])
  const asks = await stillAsks(rt, state)
  return new Map(declaredClasses(rt).filter(cls => !missing.includes(cls)).map(cls => {
    const plain = policyAnswer(document, cls, rt.options.seed, agents, answersOf(rt))
    // A Business signs its policy whole, so there the app has no answer of its own.
    const own = !rt.options.trust && plain === answers.autonomous && formAnswer(document, cls) === 'unnamed' ? rt.options.companyPolicy?.unnamed?.[cls] : undefined
    const answer = own ?? plain
    return [cls, cls === 'external' ? withAsks(answer, asks) : answer]
  }))
}

/** The Business sends this app a freshly signed copy every few minutes, also where nothing changed, and each one counts for a quarter of an
 * hour at most. So the end of the copy that is held now is no end of the policy: it is when agents stop if the Business falls silent. */
function confirmed(rt: Runtime, { iat, expires }: PolicyState): string {
  if (iat === null || expires === null) return ''
  return ` <span data-policy-confirmed="${expires > rt.now()}">Your Business confirms it to this app every few minutes, last ${time(iat * 1000)}. ${expires > rt.now()
    ? `If it stops doing that, agents can do nothing here from ${time(expires)}.` : `Nothing has come since, so agents can do nothing here since ${time(expires)}. Check in your Business that it still lists this app.`}</span>`
}

/** `asks`: this session only reads, so an owner sees where to open the app in place of the forms. */
function setup(rt: Runtime, state: PolicyState, owner: boolean, asks: boolean, lines: ReadonlyMap<ClassId, string>): string {
  const missing = unanswered(rt, state), current = publicState(rt, state), classes = declaredClasses(rt)
  const defaults = state.revision === 0, quick = owner && !asks && !rt.options.trust && !!state.document && (defaults || formShows(state.document))
  const sends = !!rt.options.ownKeys?.ask?.length
  let content = '<h2 id="policy-title">Agent policy</h2>'
  if (quick) content += `<p>${defaults ? 'Your agent uses these defaults. Change any action your company wants to review.' : 'These are your company’s answers. Change any of them and save.'}</p>`
  else content += `<dl class="fields">${classes.map(cls => `<div${missing.includes(cls) ? ` data-policy-question="${cls}"` : ''}><dt>${escape(className(cls))}</dt><dd>${escape(lines.get(cls) ?? 'Not answered')}</dd></div>`).join('')}</dl>`
  if (missing.length) content += '<p>Agents wait on anything not answered.</p>'
  if (owner && !asks && !quick && !rt.options.trust && state.document) content += '<p class="meta" data-policy-document-only>Your policy says more than one answer for each kind can, such as a limit or a rule for one agent. Change it in the document below.</p>'
  if (current.policy.spend_caps === 'not_enforced') content += '<p class="notice" data-spend-caps="not-enforced">Paid AI spend caps are not enforced by this app. A saved cap does not limit provider charges.</p>'
  if (rt.options.trust) content += `<p>Managed in Business.${confirmed(rt, state)}</p><a href="${escape(setupUrl(rt, state))}">Manage policy in Business</a>`
  else if (owner && asks) content += openFromBusiness(rt, 'change these answers')
  else if (owner) {
    const draft = state.document ?? { schema: SCHEMA, catalogue: CATALOGUE, rules: [], reviewers: ['role:owner'], spend: { none: true } }
    // A save keeps what no answer here changes: ids, approvers, waits, reviewers and the rule for the rest.
    const held = defaults ? firstPolicy(draft, classes) : draft
    const atOnce = defaults ? sendsAtOnce(rt, state) : []
    if (quick) content += `<form action="/agents/api/policy" method="post" data-json-action data-create-policy data-method="PUT" data-policy-unnamed="${escape(JSON.stringify(restRules(held, classes)))}" data-policy-document="${escape(JSON.stringify(held))}" novalidate>${classes.map(cls => {
      const answer = formAnswer(draft, cls), line = lines.get(cls), terms = askTerms(draft.rules.find(rule => rule.class === cls) ?? draft.rules.find(rule => rule.class === '*'))
      const more = answer && line !== answers[answer === 'unnamed' ? 'autonomous' : answer] && line !== stillHeld(rt, cls) ? line : undefined
      const open = cls === 'external' && atOnce.length > 0
      return choice(cls, offeredAnswers(rt, cls, answer), open ? undefined : answer, [more ?? (terms && line), terms].filter(Boolean).map(text => text!.replace(/\.$/, '')).join('. ') || undefined,
        (open ? notChosen(atOnce) : '') + (sends && cls === 'external' ? sendsUnasked('If you let answers go') : ''))
    }).join('')}${paidAI}<p><button type="submit">Save policy</button></p></form>`
    content += `<details data-policy-editor><summary>Edit policy document</summary><form action="/agents/api/policy" method="post" data-json-action data-method="PUT"><label for="policy-document">Policy document</label><p id="policy-help" class="meta">Each declared class needs an unscoped rule: autonomous, review, approval or blocked. Review rules need reviewers; approval rules need approvers and a wait such as P30D. For paid AI, set spend caps; they are not enforced here. Saving applies the policy at once.</p>${sends ? sendsUnasked('With a rule for the class external that says autonomous or review') : ''}<textarea id="policy-document" name="document" rows="16" spellcheck="false" aria-describedby="policy-help" required>${pretty(draft)}</textarea><p class="meta">Example rules</p><pre>${pretty([
      { id: 'internal-work', class: 'standard', do: 'review' },
      { id: 'external-approval', class: 'external', do: 'approval', approver: ['role:owner'], wait: 'P30D' },
      { id: 'no-deletion', class: 'destructive', do: 'blocked' },
    ])}</pre><p><button type="submit">Save policy document</button></p></form></details>`
  }
  return `<section aria-labelledby="policy-title">${content}</section>`
}

function queueSection(queue: Queue, rows: string, cursors: Record<Queue, number | undefined>, next?: number, elsewhere = '') {
  if (!rows && !next && !cursors[queue]) return ''
  const title = queue === 'approvals' ? 'Waiting for approval' : 'To review'
  const link = (label: string, after?: number) => {
    const params = new URLSearchParams()
    for (const [name, value] of Object.entries({ ...cursors, [queue]: after })) {
      if (value !== undefined) params.set(name + 'After', String(value))
    }
    return `<a href="/agents${params.size ? '?' + escape(params.toString()) : ''}#${queue}-title">${label} ${queue}</a>`
  }
  const links = (cursors[queue] ? link('Newest') : '') + (next ? link('Older', next) : '')
  const items = rows ? `<ul class="stack">${rows}</ul>` : elsewhere ? `<p>Nothing on this page is waiting for you.</p>${elsewhere}` : empty(`No pending ${queue} on this page.`)
  return `<section aria-labelledby="${queue}-title"><h2 id="${queue}-title">${title}</h2>${items}${links ? `<nav aria-label="Browse ${queue}">${links}</nav>` : ''}</section>`
}

function waitingSection(items: WaitingWork[]): string {
  if (!items.length) return ''
  return `<section aria-labelledby="waiting-title"><h2 id="waiting-title">Waiting for you</h2><ul class="stack">${items.map(item => `<li><a class="row-title" href="${escape(item.path)}">${escape(item.title)}</a><p class="meta">${escape(item.detail)}</p></li>`).join('')}</ul></section>`
}

function reviewFeed(rt: Runtime, items: Review[], proven: boolean): string {
  const visible = items.filter(item => item.state === 'open' || item.state === 'flagged')
  return visible.map(item => {
    const facts = (item.classes ?? []).filter((entry: ClassAndFacts) => !hasAmount(entry)).map((entry: ClassAndFacts) => factsSentence(entry)).join('; ')
    return `<li data-review-id="${escape(item.id)}" data-review-state="${escape(item.state)}"><p class="row-title">${escape(actionName(rt, item.tool, uriOf(item.summary)))}${item.state === 'flagged' ? ' <span class="tag">Flagged</span>' : ''}</p><p class="meta">${escape([attribution(item), facts].filter(Boolean).join(' · '))}</p>${requestSummary(rt, item)}${proven ? `<div class="actions">${action(`/agents/api/reviews/${encodeURIComponent(item.id)}/reviewed`, 'Mark reviewed', 'data-review-action="reviewed"')}${action(`/agents/api/reviews/${encodeURIComponent(item.id)}/flag`, 'Flag', 'class="secondary" data-review-action="flag"')}${item.undo.available ? action(`/agents/api/reviews/${encodeURIComponent(item.id)}/undo`, 'Undo', 'class="secondary" data-review-action="undo"') : ''}</div>` : ''}</li>`
  }).join('')
}

const hasAmount = (entry: ClassAndFacts) => entry.class === 'money' || entry.class === 'commitment'

// Keep the monetary facts visible before the buttons, even without a saved rule or summary.
function requestSummary(rt: Runtime, item: Approval | Review): string {
  const display = moneyDisplay(rt, item.tool)
  const amounts = (item.classes ?? []).filter(hasAmount)
    .map((entry: ClassAndFacts) => factsSentence(entry, display))
  return actionSummary(item.summary, display, amounts.length ? `<p class="meta">${escape(amounts.join('; '))}</p>` : '')
}

function approvalFeed(rt: Runtime, items: Approval[]): string {
  const pending = items.filter(item => item.state === 'pending'), replaced = overtaken(items)
  return pending.map(item => `<li><a class="row-title" href="/agents/approvals/${segment(item.id)}" data-approval-id="${escape(item.id)}">${escape(actionName(rt, item.tool, uriOf(item.summary)))}</a><p class="meta">${escape(attribution(item))} · expires ${time(item.expires_at)}</p>${newer(replaced.get(item.id))}${requestSummary(rt, item)}</li>`).join('')
}

/** One line on the requests that an update of the app closed, for as long as they could still have been answered. */
function closedByUpdate(rt: Runtime, items: Approval[]): string {
  const closed = items.filter(item => item.code === 'approval_unbound' && rt.now() < Date.parse(item.expires_at))
  if (!closed.length) return ''
  const names = itemNames(rt, closed), links = closed.slice(0, ALSO_SHOWN).map(item => `<a href="/agents/approvals/${segment(item.id)}">${escape(names.get(item.id))}</a>`)
  return `<p class="meta" data-approvals-closed-by-update>An update of this app closed ${closed.length === 1 ? 'this request' : `these ${closed.length} requests`} before anybody answered: ${links.join(', ')}${closed.length > links.length ? ` and ${closed.length - links.length} more` : ''}. Nothing ran. If you still want ${closed.length === 1 ? 'it' : 'one'}, ask the agent to make it again.</p>`
}

/** Says that the agent asked again about the same item, on the request it asked first. */
const newer = (later: Approval | undefined) => later?.state === 'executed' ? `<p class="notice" data-approval-overtaken="ran">The agent asked again for the same item, and <a href="/agents/approvals/${segment(later.id)}">that later request ran</a>. Approve this one only if you want it done as well.</p>` : later ? `<p class="notice" data-approval-overtaken>The agent later made <a href="/agents/approvals/${segment(later.id)}">another request for the same item</a>. Check which one you want before you approve this.</p>` : ''

/** Other requests of this kind, each shown in full. A tick approves that one with its own evidence and no other. The browser
 * is told to forget ticks (`autocomplete`): after a reload the same place in the list can be a request that came in since. */
function alsoWaiting(rt: Runtime, current: Approval, others: Approval[], form: string, lasting: boolean): string {
  if (!others.length) return ''
  const shown = others.slice(0, ALSO_SHOWN), names = itemNames(rt, [current, ...shown])
  return `<div data-also-waiting><h2>${others.length === 1 ? 'Also this one?' : `Also these ${others.length}?`}</h2><p class="meta">The same agent also waits for a yes to ${others.length === 1 ? 'this' : 'these'}. Tick any you want to approve with the one above. The others keep waiting.</p><ul class="also">${shown.map((item, index) => {
    const name = names.get(item.id)
    return `<li><label class="choice"><input type="checkbox" autocomplete="off" form="${form}" data-also="/agents/api/approvals/${segment(item.id)}/approve" data-revision="${pretty(item.revision)}" data-summary="${escape(item.summary_sha256)}" data-name="${escape(name)}" aria-describedby="also-${index}"> ${escape(name)}</label><p class="meta">Expires ${time(item.expires_at)}</p><div id="also-${index}">${requestSummary(rt, item)}</div></li>`
  }).join('')}</ul>${others.length > shown.length ? `<p><a href="/agents#approvals-title">See the other ${others.length - shown.length} on Agents</a></p>` : ''}${lasting ? `<p><button type="submit" form="${form}" name="yes" value="once">Yes only to the one above and those ticked</button></p><p><button type="submit" form="${form}" name="yes" value="standing" class="secondary">Yes to those ticked, and to the one above and later ones</button></p>`
    : `<p><button type="submit" form="${form}">Approve the one above and those ticked</button></p>`}</div>`
}
const ALSO_SHOWN = 20

function countTable(counts: Count[], since: number): string {
  const rows = counts.filter(row => row.count > 0)
  if (!rows.length) return ''
  return `<section aria-labelledby="week-title"><h2 id="week-title">This week</h2><p class="meta">Since ${time(since)}</p><table aria-labelledby="week-title"><thead><tr><th scope="col">Kind of action</th><th scope="col">Handled</th><th scope="col">Calls</th></tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${escape(className(row.class))}</th><td>${escape(decisionName(row.decision))}</td><td data-agents-count data-class="${escape(row.class)}" data-decision="${escape(row.decision)}">${row.count}</td></tr>`).join('')}</tbody></table></section>`
}

type GrantView = Awaited<ReturnType<typeof installerGrants>>[number]
const grantState: Record<string, string> = { active: 'Active', revoked: 'Revoked', superseded: 'Replaced by a newer grant', expired: 'Expired', key_withdrawn: 'Ended: its install key was withdrawn', job_withdrawn: 'Ended: the job is no longer offered', sponsor_changed: 'Ended: the owner changed' }
function grantList(grants: GrantView[]): string {
  if (!grants.length) return ''
  const live = new Set(grants.filter(grant => grant.state === 'active').map(grant => grant.agent.id))
  return `<section aria-labelledby="grants-title"><h2 id="grants-title">Agent grants</h2><p class="meta">Grants the installing agent gave itself under install authority. Revoking an agent ends its grants and refuses new ones.</p><ul class="stack">${grants.map(grant => `<li data-agent-grant="${escape(grant.id)}" data-agent-grant-state="${escape(grant.state)}"><p class="row-title">${escape(grant.agent.name)}</p><p class="meta">${escape(grant.job)}: ${escape(grant.scopes.join(', '))}</p><p class="meta">${escape(grantState[grant.state])} · granted ${time(grant.issued_at)} · ends ${time(grant.expires_at)}</p>${grant.state === 'active' && live.delete(grant.agent.id) ? action(`/agents/api/agents/${encodeURIComponent(grant.agent.id)}/revoke`, 'Revoke', `data-agent-revoke="${escape(grant.agent.id)}"`) : ''}</li>`).join('')}</ul></section>`
}

const LINK_ENDED = 'The link to your Business ended, so its agents are stopped.'
/** The state of the agents, and under it what that means for the AI the app runs by itself. Released apps look for `data-agents-state`
 * and put a line of their own after it, so it stays one paragraph of plain text. */
async function heading(rt: Runtime, state: PolicyState, owner: boolean): Promise<string> {
  const { db, trust, ownAi, name } = rt.options
  const [ended, held] = await Promise.all([!!trust && linkEnded(db), ownAi ? ownAiHeld(db, trust) : null]), line = await ownAi?.(held)
  // After a Stop a pause still holds the app's own agents, but a Resume from the Business is nothing to wait for.
  const paused = state.paused || state.localPaused, says = paused ? 'Agents are paused.' : ended ? LINK_ENDED : 'Agents are on.'
  const more = ended ? paused ? `<p>${LINK_ENDED}</p>` : '' : state.paused ? '<p>Paused in Business.</p>' : ''
  const buttons = owner ? `<div class="actions">${line && held?.stop ? action('/agents/api/own-ai', `Let ${name}’s own AI go on`, 'class="secondary" data-own-ai-resume', `<input type="hidden" name="stop" value="${escape(held.stop)}">`) : ''}${action('/agents/api/pause', state.localPaused ? 'Resume agents' : 'Pause agents', 'data-agents-pause', `<input type="hidden" name="paused" value="${!state.localPaused}">`)}</div>` : ''
  return `<div class="heading"><div><h1>Agents</h1><p data-agents-state>${says}</p>${more}${line ? `<p data-own-ai>${escape(line)}</p>` : ''}</div>${buttons}</div>`
}

async function dashboard(rt: Runtime, request: Request, person: Person): Promise<Response> {
  const role = businessRole(rt.options.people, person), canAudit = seesRequests(rt, person)
  const today = Math.floor(rt.now() / 86400000), weekStart = (today - (new Date(rt.now()).getUTCDay() + 6) % 7) * 86400000
  const params = new URL(request.url).searchParams
  const approvals = queueCursor(params, 'approvalsAfter'), reviews = queueCursor(params, 'reviewsAfter')
  if (approvals === null || reviews === null) return shell(rt, 'Agents', '<h1>Invalid page</h1><a href="/agents">Open newest items</a>', 400, true)
  const cursors = { approvals, reviews }
  const [state, approvalPage, reviewPage, waiting, counts, recent] = await Promise.all([
    policyState(rt), approvalQueue(rt, person, approvals), reviewQueue(rt, person, reviews), rt.options.waiting?.(person) ?? [],
    canAudit ? rt.options.db.prepare("SELECT c.value AS class,json_extract(a.row,'$.decision') AS decision,count(*) AS count FROM agent_door_audit a,json_each(a.classes) c WHERE a.at>=? AND a.at<=? GROUP BY c.value,json_extract(a.row,'$.decision') ORDER BY c.value,decision")
      .bind(new Date(weekStart).toISOString(), new Date(rt.now()).toISOString()).all<Count>() : null,
    canAudit ? recentActivity(rt) : null,
  ])
  const complete = publicState(rt, state).policy.complete
  const asks = !!reviewPage.items.length || role === 'owner' && !rt.options.trust ? await asksForOpen(rt, request) : false
  const policy = canAudit ? setup(rt, state, role === 'owner', asks, await policyLines(rt, state)) : ''
  let content = await heading(rt, state, role === 'owner')
  if (canAudit && await pendingRetirement(rt.options.db, state.document)) content += `<p data-policy-retirement>${escape(retirementNotice)} <a href="${escape(rt.options.trust ? setupUrl(rt, state) : '#policy-title')}">${rt.options.trust ? 'Manage policy in Business' : 'Edit policy'}</a></p>`
  if (!complete) content += policy
  if (asks && reviewPage.items.length) content += openFromBusiness(rt)
  const feed = approvalFeed(rt, approvalPage.items), elsewhere = canAudit && !feed ? await waitingElsewhere(rt, approvalPage.hidden) : ''
  content += queueSection('approvals', feed, cursors, approvalPage.next, elsewhere)
    + waitingSection(waiting)
    + queueSection('reviews', reviewFeed(rt, reviewPage.items, !asks), cursors, reviewPage.next) || `<section aria-label="Waiting for you"><p>Nothing is waiting for you.</p>${elsewhere}</section>`
  content += closedByUpdate(rt, approvalPage.items)
  if (offersStanding(rt)) content += standingList(person, (await (await standingDoor(rt, new Request(request.url), person)).json() as { standing: Standing[] }).standing)
  if (role === 'owner') content += await importSection(rt)
  if (recent) content += activity(rt, recent)
  if (counts) content += countTable(counts.results, weekStart)
  if (role === 'owner' && rt.options.ownerSection) content += await rt.options.ownerSection()
  if (role === 'owner' && rt.options.installer) content += grantList((await installerGrants(rt)).filter(grant => !isOwnKeyAgent(grant.agent.id)))
  if (role === 'owner' && rt.options.ownKeys) content += `<section aria-labelledby="own-agent-title"><h2 id="own-agent-title">Your own agent</h2><p>Let an agent you run, such as Claude Code or Codex, use this app. See what it did last and stop it.</p><a href="${OWN_KEYS_PAGE}" data-own-keys-link>Let your own agent in</a></section>`
  if (complete) content += policy
  return shell(rt, 'Agents', content + zone, 200, true)
}

const takeBack = (id: string) => action(`/agents/api/standing/${segment(id)}/take-back`, 'Take back', 'class="secondary" data-standing-action="take-back"')
const standingWords = (item: Standing) => item.words ?? 'This app no longer sends this kind.'
const resting = 'Not in use now: agents are paused, company policy decides these itself, or the access of the person who gave it has changed since.'
const giver = (item: Standing) => escape(item.given_by.name ?? 'Another person')
/** What the owners' lasting yeses let agents do, each with its take-back for the person who gave it. */
function standingList(person: Person, items: Standing[]): string {
  const active = items.filter(item => !item.revoked_at), own = (item: Standing) => item.given_by.id === person.id
  if (!active.length) return ''
  const lead = active.every(own) ? 'You gave a lasting yes to these. Take one back and the next one asks you again, unless company policy decides it.' : 'Owners gave a lasting yes to these. Whoever gave one can take it back, and then the next one asks again, unless company policy decides it.'
  return `<section aria-labelledby="standing-title"><h2 id="standing-title">Goes out without asking you</h2><p class="meta">${lead}</p><ul class="stack">${active.map(item => `<li data-standing-id="${escape(item.id)}"><a class="row-title" href="/agents/standing/${segment(item.id)}">${escape(standingWords(item))}</a><p class="meta">${own(item) ? '' : `${giver(item)} said yes · `}Since ${time(item.granted_at)}${item.in_force ? '' : ` · ${resting}`}</p>${own(item) ? `<div class="actions">${takeBack(item.id)}</div>` : ''}</li>`).join('')}</ul></section>`
}
async function standingPage(rt: Runtime, request: Request, person: Person, id: string): Promise<Response> {
  const response = await standingDoor(rt, request, person, id)
  if (!response.ok) return shell(rt, 'Lasting yes', '<h1>Not found</h1><p>It does not exist, or it is not yours to see.</p><a href="/agents">Open Agents</a>', response.status)
  const { standing } = await response.json() as { standing: Standing }
  const own = standing.given_by.id === person.id
  const state = standing.revoked_at ? 'taken-back' : standing.in_force ? 'in-force' : 'not-in-use'
  const status = standing.revoked_at ? `Taken back ${time(standing.revoked_at)}. The next one of this kind asks you again, unless company policy or a newer lasting yes decides it.` : standing.in_force ? 'Agents do this without asking you.' : resting
  return shell(rt, 'Lasting yes', `<h1>${own ? 'Your lasting yes' : 'Lasting yes'}</h1><section aria-label="Lasting yes"><p class="state" data-standing-state="${state}"><strong>${status}</strong></p><p>${escape(standingWords(standing))}</p><p class="meta">${own ? 'You' : giver(standing)} said yes ${time(standing.granted_at)} on <a href="/agents/approvals/${segment(standing.granted_by_approval)}">the first request</a>.${own || standing.revoked_at ? '' : ' Only they can take it back.'}</p>${standing.revoked_at || !own ? '' : takeBack(id)}</section><p><a href="/agents">Open Agents</a></p>${zone}`)
}

interface Mark { ref: string; name?: string; person: string; at: string }
const sponsorOf = (item: Approval) => typeof item.prepared_by.for === 'string' ? '' : item.prepared_by.for.id

/** What an approval left behind: nothing, or the lasting yes with the way to end it for the person who gave it. */
async function standsNow(rt: Runtime, request: Request, person: Person, approval: Approval): Promise<string> {
  if (!approval.standing) return `<p>${escape(approvalScope.after)}</p>`
  if (!approval.standing_approval) return `<p>${escape(standingScope.afterOnce)}</p>`
  const response = await standingDoor(rt, new Request(request.url), person, approval.standing_approval)
  if (!response.ok) return `<p>${escape(approval.standing.words)}</p><p class="meta">The owner gave a lasting yes and can take it back.</p>`
  const { standing } = await response.json() as { standing: Standing }
  if (standing.revoked_at) return `<p>${escape(standingScope.afterTakenBack)}</p>`
  return `<p data-approval-standing>${escape(standingWords(standing))}</p><p>${standing.in_force ? escape(standingScope.afterStanding) : resting} <a href="/agents/standing/${segment(standing.id)}" data-standing-link>${standing.given_by.id === person.id ? 'Take it back' : 'Open it'}</a></p>`
}

/** What the app still has to do after a yes. The door hands the request over and hears nothing after that, so it says when, as the tool
 * told it, and where a person stops it. Where the tool names no time, it says that it does not know. */
function comesLater(rt: Runtime, { tool, planned }: Approval): string {
  const app = `<a href="/app">${escape(rt.options.name)}</a>`
  if (!planned) return rt.tools.find(item => item.name === tool)?.readOnly === false ? `<p class="meta" data-approval-later="unknown">This page does not know whether the app still has something planned for this request. See it or stop it in ${app}.</p>` : ''
  const place = planned.stop ? `<a href="${escape(planned.stop)}" rel="noreferrer" data-approval-stop>its page</a>` : app
  return Date.parse(planned.at) > rt.now() ? `<p data-approval-later="planned"><strong>Planned for ${time(planned.at)}.</strong> The app does it then by itself. To stop it before then, open ${place}.</p>`
    : `<p data-approval-later="passed">This was planned for ${time(planned.at)}. This page does not know whether it happened. See ${place}.</p>`
}

/** Why nothing followed a yes that came after its time, and what to do about it. */
function cameLate({ late, code, approvals }: Approval): string {
  const yes = (approvals as Mark[]).at(-1)!
  return `<p data-approval-late>${code === 'approval_expired' ? `The time to answer ended ${time(late!)}, before the yes could be carried out.` : `This was for ${time(late!)}. The yes came ${time(yes.at)}, when that had passed.`}</p><p class="meta">This request is closed. If you still want it, ask the agent to make a new one${code === 'approval_expired' ? '' : ', for a time that is still to come'}.</p>`
}

/** Why the last yes carried nothing out, and from when another can. */
function returnedYes(rt: Runtime, { name, at, message, again_from }: NonNullable<Approval['returned']>): string {
  const next = !again_from ? 'This ends by itself, but the app does not say when.' : rt.now() < Date.parse(again_from) ? `A yes can work from ${time(again_from)}.` : 'A yes can work again now.'
  return `<div class="notice" data-approval-returned><p><strong>${escape(name)} said yes ${time(at)}, and nothing ran.</strong></p><p>${escape(message)}</p><p>The request still waits, with the same words. ${next}</p></div>`
}

/** Who can still find out what came of a yes: the app's own record, read anew each time, or only the app and its service. */
function notConfirmed(rt: Runtime, { since, saved, checks }: NonNullable<Approval['unconfirmed']>): string {
  const heard = saved ? '' : since ? `The yes was given ${time(since)}, and the app has not said what came of it. ` : ''
  return `<p data-approval-unconfirmed="${checks ? 'checks' : 'elsewhere'}">${heard}${checks ? 'Each time this page opens, the app looks in its own record. It does not show the outcome yet.' : `This page cannot find out by itself. See <a href="/app">${escape(rt.options.name)}</a>, or the service it uses.`} Opening this page repeats nothing.</p>`
}

/** Both sets of facts of a finished request, where they moved while it waited. */
function factsMoved(rt: Runtime, approval: Approval, now: ClassAndFacts[]): string {
  const said = (classes: ClassAndFacts[]) => classes.map(entry => factsSentence(entry, moneyDisplay(rt, approval.tool))).join('; ')
  return `<p class="meta" data-approval-facts>When this was asked: ${escape(said(approval.classes))}. When it ${approval.state === 'executed' ? 'ran' : 'ended'}: ${escape(said(now))}.</p>`
}

/** Whose stop ended a request, where it was asked with an own key. */
async function stoppedKey(rt: Runtime, person: Person, { prepared_by: { agent } }: Approval): Promise<string | undefined> {
  const id = typeof agent === 'string' ? agent : agent.id
  if (!isOwnKeyAgent(id)) return undefined
  const by = await rt.options.db.prepare("SELECT revoked_person FROM agent_door_installer_grants WHERE agent=? AND revoked_by='owner'").bind(id).first<string>('revoked_person')
  return `Refused: asked with a key ${by === person.id ? 'you stopped' : 'that was stopped'}`
}

async function approvalPage(rt: Runtime, request: Request, person: Person, id: string): Promise<Response> {
  const response = await approvalDoor(rt, request, person, id)
  if (!response.ok) return await elsewherePage(rt, person, id) ?? shell(rt, 'Approval', '<h1>Request not found</h1><p>It does not exist, or it is not yours to see.</p><a href="/agents">Open Agents</a>', response.status)
  const { approval } = await response.json() as { approval: Approval }
  if (approval.code === 'subject_erased') return shell(rt, 'Approval', '<h1>Record erased</h1><p>This approval is closed because the record was erased.</p><a href="/agents">Open Agents</a>', 200)
  const eligible = await matchingRefs(rt, person, sponsorOf(approval), approval.approvers)
  const status = approval.code === 'agent_revoked' ? await stoppedKey(rt, person, approval) : approval.only_closes ? 'Nothing can run this any more: the Business it was asked under has ended' : undefined
  const marks = approval.approvals as Mark[]
  const waiting = await undecidedBy(rt, person, approval)
  const evidence = `<input type="hidden" name="revision" value="${pretty(approval.revision)}"><input type="hidden" name="summary_sha256" value="${escape(approval.summary_sha256)}">`
  const name = actionName(rt, approval.tool, uriOf(approval.summary))
  const rules = (approval.rules ?? []).map(rule => {
    const facts = approval.classes?.find(entry => entry.class === rule.class)
    const answer = rule.do in answers ? answersOf(rt)[rule.do as keyof typeof answers] : words(rule.do)
    const measure = facts && !hasAmount(facts) ? measureText(facts) : ''
    return `${answer} for ${className(rule.class).toLowerCase()}${measure ? ` (${measure})` : ''}`
  })
  let content = `<h1>${escape(name)}</h1><p class="lead">${escape(attribution(approval))}</p><section aria-label="Request"><p class="state" data-approval-state="${escape(approval.state)}"${approval.code ? ` data-approval-code="${escape(approval.code)}"` : ''}><strong>${escape(status ?? approvalStatus(approval.state, approval.code, waiting, eligible.length > 0, approval))}</strong>${approval.state === 'pending' ? ` · expires ${time(approval.expires_at)}` : approval.ran_at ? ` · ${time(approval.ran_at)}` : ''}</p>`
  if (approval.notice || approval.notice_unknown) content += `<p class="notice" data-approval-notice>${escape(approval.notice ?? `${rt.options.name} could not check now whether something has changed about this since it was asked.`)}</p>`
  if (approval.returned) content += returnedYes(rt, approval.returned)
  if (approval.unconfirmed) content += notConfirmed(rt, approval.unconfirmed)
  if (approval.state === 'uncertain' && approval.message) content += `<p data-approval-reason>${escape(approval.message)}</p>`
  if (approval.state === 'refused') content += `${approval.message && !knownReason(approval.code!) ? `<p data-approval-reason>${escape(approval.message)}</p>` : ''}${approval.late ? cameLate(approval) : approval.started === false || approval.code && !['execution_failed', 'output_invalid'].includes(approval.code) ? `<p class="meta">This request is closed. ${approval.code === 'taken_back' ? 'Nothing ran. There is nothing left to answer.' : approval.code === 'agent_revoked' ? 'Nothing ran and nothing is left to answer. This agent can ask for nothing more.' : 'If you still want it, ask the agent to make a new one.'}</p>` : ''}`
  if (approval.state === 'expired') content += '<p class="meta">The time to answer is over and nothing was done. If you still want it, ask the agent to make a new request.</p>'
  if (approval.classes_now) content += factsMoved(rt, approval, approval.classes_now)
  if (marks.length) content += `<p class="meta">Approved by ${marks.map(mark => `${escape(mark.name ?? 'a person')}, ${time(mark.at)}`).join('; ')}</p>`
  const { declined, links } = approval
  if (declined) content += `<p class="meta">Declined by ${escape(declined.name)}, ${time(declined.at)}</p>${declined.reason ? `<p>Reason, which the agent can read:</p><div class="words" data-decline-reason>${escape(declined.reason)}</div>` : ''}`
  if (links?.length) content += `<p>Result: ${links.map(link => `<a href="${escape(link.url)}" rel="noreferrer" data-approval-result>${escape(link.name)}</a>`).join(', ')}</p>`
  const deciding = approval.state === 'pending' && waiting
  const queue = deciding || approval.state === 'executed' ? (await approvalQueue(rt, person)).items : []
  const later = deciding ? overtaken(queue).get(approval.id) : undefined
  content += newer(later)
  const doubtful = deciding ? unclearBefore(queue, approval, rt.now() - REPLAY_WINDOW_MS) : undefined
  if (doubtful) content += `<p class="notice" data-approval-doubtful>The app cannot say what came of <a href="/agents/approvals/${segment(doubtful.id)}">an earlier request of this kind</a> from the same agent. It may have been sent or saved. If this one is for the same thing, approve it only when you know that nothing went out then.</p>`
  content += requestSummary(rt, approval)
  if (approval.state === 'executed' && approval.summary.withheld && !links?.length && !approval.planned && rt.tools.find(item => item.name === approval.tool)?.readOnly === false) content += '<p class="meta" data-approval-result="unknown">This page does not know where the result can be read.</p>'
  if (deciding && approval.only_closes) content += `<div class="decide"><form action="/agents/api/approvals/${segment(id)}/reject" method="post" data-json-action>${evidence}<p id="dismiss-does" class="meta">Dismiss closes this request. Nothing is done.</p><button type="submit" data-approval-action="reject" aria-describedby="dismiss-does">Dismiss</button></form></div>`
  else if (deciding && await asksForOpen(rt, request)) content += openFromBusiness(rt)
  else if (deciding) {
    // Offer only what this person can decide.
    const others: Approval[] = []
    for (const item of alongside(queue, approval)) if (await undecidedBy(rt, person, item)) others.push(item)
    const url = `/agents/api/approvals/${segment(id)}`
    // A later request for the same item ran. The answer that repeats nothing stands out.
    const lasting = approval.yes === 'standing', again = later?.state === 'executed'
    const plain = (scope: string) => `<p id="approval-scope" class="meta">${escape(scope)}</p><button type="submit"${again ? ' class="secondary"' : ''} data-approval-action="approve" aria-describedby="approval-scope">${again ? 'Approve this one too' : 'Approve'}</button>`
    const answer = !approval.standing ? plain(others.length ? approvalScope.beforeTicked : approvalScope.before)
      : approval.yes === 'none' ? `<p class="notice">${escape(standingOver[approval.over!])}${approval.again_from ? ` A yes can work from ${time(approval.again_from)}.` : ''}</p>`
      // The yes that covers least comes first and stands out, also for whoever presses Enter. The lasting one stands beside its own words.
      : lasting ? `<p id="yes-once" class="meta">${escape(standingScope.once)}</p><p><button type="submit" name="yes" value="once" data-approval-action="approve-once" aria-describedby="yes-once">Yes to this one only</button></p><p data-approval-standing>${escape(approval.standing.words)}</p><p id="yes-standing" class="meta">${escape(standingScope.standing)}</p><p><button type="submit" name="yes" value="standing" class="secondary" data-approval-action="approve" aria-describedby="yes-standing">Yes, to this and later ones</button></p>${others.length ? `<p class="meta">${escape(standingScope.ticked)}</p>` : ''}`
      : plain((kindTool(rt, approval.standing.surface)?.standing?.once ? standingScope.each : standingScope.policy) + (others.length ? ` ${standingScope.ticked}` : ''))
    content += `<div class="decide"><form id="approve-form" action="${url}/approve" method="post" data-json-action data-approve-also>${evidence}${answer}</form><form action="${url}/reject" method="post" data-json-action>${evidence}<label for="decline-reason">If you ${again ? 'dismiss it' : 'decline'}, why? (optional)</label><p id="decline-help" class="meta">The agent reads this with your answer.</p><textarea id="decline-reason" name="reason" rows="2" maxlength="${DECLINE_REASON_LENGTH}" aria-describedby="decline-help"></textarea><p id="decline-does" class="meta">${again ? 'Dismiss' : 'Decline'} closes this request and nothing is done. The agent can ask again.</p><p><button type="submit"${again ? '' : ' class="secondary"'} data-approval-action="reject" aria-describedby="decline-does">${again ? 'Dismiss' : 'Decline'}</button></p></form>${approval.yes === 'none' ? '' : alsoWaiting(rt, approval, others, 'approve-form', lasting)}</div>`
  } else if (approval.state === 'executed') {
    const others = alongside(queue, approval), names = itemNames(rt, [approval, ...others])
    content += `<div data-approval-stands><h2>What stands now</h2>${comesLater(rt, approval)}${await standsNow(rt, request, person, approval)}${others.length ? `<p data-approvals-more>${others.length} more from the same agent ${others.length === 1 ? 'waits' : 'wait'} for you. The yes here did not include ${others.length === 1 ? 'it' : 'them'}.</p><ul class="items">${others.slice(0, ALSO_SHOWN).map(item => `<li><a href="/agents/approvals/${segment(item.id)}">${escape(names.get(item.id))}</a></li>`).join('')}</ul>` : ''}</div>`
  }
  content += `<details><summary>Details</summary><dl class="fields"><div><dt>Policy</dt><dd>${rules.length ? escape(rules.join('; ')) : 'No rule was recorded.'}</dd></div><div><dt>Who decides</dt><dd>${escape(await approverNames(rt, approval.approvers, businessPerson(rt)))}</dd></div><div><dt>Policy version</dt><dd>${escape(approval.revision ?? 'Not set')}</dd></div><div class="id"><dt>Action</dt><dd>${escape(approval.tool)}</dd></div>${references(approval.summary)}</dl></details></section>`
  return shell(rt, name, content + zone)
}

/** Server-rendered person door. The JSON APIs use the same visibility-filtered queues. */
export async function agentPage(rt: Runtime, request: Request, person: Person | null): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return shell(rt, 'Agents', '<h1>Method not allowed</h1>', 405)
  const path = new URL(request.url).pathname
  // The same words for every approval link: signed out, nobody learns whether a request exists or how it ended.
  if (!person || !person.active) return shell(rt, 'Agents', `<h1>Agents</h1><p>${path.startsWith('/agents/approvals/') ? 'This link opens a request that an agent sent for approval. Sign in to read it and decide.' : 'Sign in to see agent work.'}</p><a class="button" href="/signin?returnTo=${segment(path)}">Sign in</a>`)
  const read = request.method === 'HEAD' ? new Request(request.url, { method: 'GET', headers: request.headers }) : request
  let response: Response
  if (path === '/agents' || path === '/agents/') response = await dashboard(rt, read, person)
  else if (path === ACTIVITY_PAGE) response = await activityPage(rt, read, person)
  else if (path === OWN_KEYS_PAGE && rt.options.ownKeys) response = await ownKeysPage(rt, read, person)
  else {
    const match = /^\/agents\/(approvals|standing)\/([^/]+)\/?$/.exec(path)
    if (!match) return shell(rt, 'Agents', '<h1>Not found</h1><a href="/agents">Open Agents</a>', 404)
    let id: string
    try { id = decodeURIComponent(match[2]) } catch { return shell(rt, 'Approval', '<h1>Not found</h1><p>This approval link is broken.</p><a href="/agents">Open Agents</a>', 400) }
    response = await (match[1] === 'standing' ? standingPage : approvalPage)(rt, read, person, id)
  }
  return request.method === 'HEAD' ? new Response(null, { status: response.status, headers: response.headers }) : response
}
