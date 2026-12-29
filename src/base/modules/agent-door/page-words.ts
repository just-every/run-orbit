import { classDefinition, isClass, type ClassId } from './policy/catalogue.ts'
import { monetary, scopeFields, type Disposition, type PolicyDocument, type Rule } from './policy/document.ts'
import type { AuditRow } from './audit.ts'
import { savedTool } from './resource-tool.ts'
import type { ApprovalDisplaySummary, ApprovalSummary, ClassAndFacts, Runtime, ToolDefinition } from './types.ts'

/** Owner wording for the person pages: names and sentences in place of ids, codes and JSON. */
const classLabels: Record<ClassId, string> = {
  standard: 'Everyday work', external: 'Sending outside the company', money: 'Financial actions', commitment: 'Commitments',
  accounts: 'Provider accounts', gated: 'Steps a person completes', access: 'Access changes', security: 'Security settings',
  destructive: 'Deleting information', sensitive: 'Sensitive information', live: 'Running services',
}
export const answers: Record<Disposition, string> = { autonomous: 'Allow', review: 'Allow, then review', approval: 'Ask first', blocked: 'Block' }
/** The words of the answer where it was chosen: a Business offers "Never do it", this app's own form "Block". */
export const answersOf = (rt: Runtime): Record<Disposition, string> => rt.options.trust ? { ...answers, blocked: 'Never' } : answers
/** The answers in the owner's form where the app still asks while no rule names the kind. `unnamed` is said so for customer
 * sends, where the door holds the first of each kind. An app says its own (`companyPolicy.unnamed`). */
export const askingAnswers = { unnamed: 'Allow, but ask first for new kinds', autonomous: 'Allow all without asking', review: 'Allow all, then review' }
const decisions: Record<string, string> = { autonomous: 'Allowed', review: 'Allowed, to review', approval: 'Asked first', blocked: 'Blocked', unset: 'No policy yet', none: 'Not decided', owner: 'Done by the owner' }
const reasons: Record<string, string> = {
  agents_paused: 'agents were paused', policy_unset: 'no policy answer yet', policy_unavailable: 'the Business policy expired',
  policy_blocked: 'the policy blocks it', insufficient_scope: 'outside its permissions', approval_required: 'it needs approval',
  approval_unbound: 'an update of this app closed it before anybody answered', approval_authority_lost: 'the original Business authorization ended',
  approval_interrupted: 'the app was interrupted, and nothing was done', approval_rejected: 'it was declined', approval_expired: 'the request expired', approval_evidence_changed: 'the facts or policy changed first',
  consent_revoked: 'its access was withdrawn', agent_revoked: 'the key or access of this agent was stopped', sponsor_unavailable: 'the person it works for is unavailable', self_escalation: 'it would widen its own access',
  narrowing_contract_violation: 'it would widen access', revision_conflict: 'the record, or another one that shares its revision, changed first', rate_limited: 'too many requests',
  tool_not_found: 'the action no longer exists', capability_not_declared: 'this app does not offer it', resource_unavailable: 'the record is unavailable',
  execution_failed: 'it failed', decision_busy: 'another decision was running', budget_exhausted: 'the spend cap is used up', unauthenticated: 'it was not signed in',
  standing_approval_withdrawn: 'the lasting yes was taken back', no_approver: 'nobody who may answer it is left', taken_back: 'the agent took it back',
  too_late_to_ask: 'the time it was for had passed', answer_too_large: 'the answer was too large to keep',
  summary_invalid: 'the app could not describe it',
}
export const classHelp = (cls: ClassId) => cls === 'money'
  ? 'Includes payments and any other actions this app classifies as money.'
  : classDefinition(cls).when

const measures: Record<string, [string, string]> = {
  items: ['item', 'items'], recipients: ['recipient', 'recipients'], calls: ['call', 'calls'], people: ['person', 'people'], records: ['record', 'records'],
}
const counterparties: Record<string, string> = { internal: 'inside the company', known: 'for somebody this company already deals with', new: 'for somebody new to this company', public: 'for the public' }

/** The names in `summary.withheld` as a person says them. held-payload.ts leaves these parts out. */
const parts: Record<string, string> = {
  text: 'the words', recipients: 'the recipients', arguments: 'what the agent sent with it', items: 'the item details', erased: 'details about the erased person',
  'target.name': 'the name', 'target.email': 'the email address', 'target.id': 'the ID of the record', payee: 'the payee', role: 'the role', uri: 'the address of the record',
}
export function notKept(withheld: readonly string[]) {
  const omitted = new Intl.ListFormat('en').format(withheld.map(part => parts[part] ?? words(part).toLowerCase()))
  return `This summary omits ${omitted} for privacy. Older records and other copies may still contain private details.`
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** "idempotency_key" -> "Idempotency key"; "recordId" -> "Record ID". */
export const words = (key: string) => sentence(key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._-]+/g, ' ').trim().toLowerCase()).replace(/\b(id|url|uri|api|ai)\b/gi, match => match.toUpperCase())
export const isIdentifier = (key: string) => /(^|[_\s.-])(id|key|uri|url)$/i.test(key) || /[a-z](Id|Key|Uri|Url)$/.test(key)
export const className = (cls: string) => isClass(cls) ? classLabels[cls] : words(cls)
export const decisionName = (decision: string) => decisions[decision] ?? words(decision)
export const reason = (code: string) => reasons[code] ?? words(code).toLowerCase()

const titles: Record<string, string> = { 'approvals.withdraw': 'Take back a request' }
/** The action's own title (the tool's or the resource's), never its id. */
export function actionName(rt: Runtime, tool: string, resource?: unknown): string {
  const found = savedTool(rt, tool, tool === 'resources/read' ? { uri: typeof resource === 'string' ? resource : '' } : {})
  return found?.title || titles[tool] || titles[tool.replace(/^[^.]+\./, '')] || words(tool.replace(/^[^./]+[./]/, ''))
}

// A policy measure and a summary amount can use different units. Only declare
// a unit when it holds for the tool's entire history, including pending work.
type Units = Record<string, 'minor' | 'major'>
export type MoneyDisplay = { money?: Units; commitment?: Units; summary?: Units }
type DisplayTool = ToolDefinition & { moneyDisplay?: MoneyDisplay }
export function withMoneyDisplay<T extends Pick<ToolDefinition, 'name'>>(tool: T, moneyDisplay: MoneyDisplay) {
  return { ...tool, moneyDisplay }
}
export function moneyDisplay(rt: Runtime, name: string): MoneyDisplay | undefined {
  const tool: DisplayTool | undefined = rt.tools.find(tool => tool.name === name)
  return tool?.moneyDisplay
}

// A three-letter policy code alone proves neither the currency nor the scale.
// NumberFormat silently assumes two places for an unknown currency.
const currencies = new Set(Intl.supportedValuesOf?.('currency'))
export function amountText(value: number, currency?: string, units?: Units): string {
  const code = typeof currency === 'string' ? currency : ''
  if (!Number.isFinite(value)) return `Amount unavailable${code && ` (${code})`}`
  if (!code) return `${value} (this app does not say in which currency)`
  const unknown = (unit = 'in what unit') => `${value} in ${code} (this app does not say ${unit})`
  if (!currencies.has(code) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return unknown()
  const unit = units?.[code], format = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'code' })
  const digits = format.resolvedOptions().maximumFractionDigits!
  // Pass the exact decimal to Intl. Floating-point division loses cents near MAX_SAFE_INTEGER.
  const minor = () => format.format(`${value}e-${digits}` as Intl.StringNumericLiteral)
  if (unit !== 'minor' && unit !== 'major') return digits && Number.isInteger(value) ? unknown(`whether that is ${format.format(value)} or ${minor()}`) : unknown()
  if (unit === 'minor') return Number.isInteger(value) ? minor() : unknown()
  if (Number(value.toFixed(digits)) !== value) return `${code} ${value}`
  return format.format(value)
}

/** The measure and facts of one class: "1 recipient, for somebody new to this company". */
export function measureText({ class: cls, facts }: ClassAndFacts, display?: MoneyDisplay): string {
  if (!facts) return 'No details recorded'
  const parts: string[] = []
  const unit = isClass(cls) ? classDefinition(cls).measure : undefined
  if (cls === 'money' || cls === 'commitment') {
    const valid = Number.isSafeInteger(facts.measure) && facts.measure >= 0
    const units = valid ? display?.[cls] : undefined
    const amount = amountText(facts.measure, facts.currency, units)
    // Limits compare the recorded integer, which can differ from the rounded summary.
    const scale = facts.currency && currencies.has(facts.currency) && units?.[facts.currency]
    parts.push(scale === 'minor' || scale === 'major'
      ? `the policy rule compares ${amount} (${facts.measure.toLocaleString('en')} ${scale} ${facts.measure === 1 ? 'unit' : 'units'})`
      : `the policy rule compares ${amount}`)
  } else if (unit) parts.push(`${facts.measure.toLocaleString('en')} ${measures[unit][facts.measure === 1 ? 0 : 1]}`)
  if (facts.counterparty) parts.push(counterparties[facts.counterparty] ?? facts.counterparty)
  if (facts.direction) parts.push(facts.direction === 'widens' ? 'gives access' : 'removes access')
  for (const key of ['provider', 'step', 'setting', 'kind', 'service'] as const) if (facts[key]) parts.push(`${key} ${facts[key]}`)
  return parts.join(', ')
}
/** "Everyday work: 1 item". */
export const factsSentence = (entry: ClassAndFacts, display?: MoneyDisplay) => [className(entry.class), measureText(entry, display)].filter(Boolean).join(': ')

/** Finds the person a policy names. Under a Business its document holds the Business's ids, not this app's. */
export const businessPerson = ({ options: { trust, people } }: Runtime) => (id: string) => trust ? people.sponsor({ sub: id }) : people.person(id)

/** Who may decide: "The owner", "An editor", a named person, or the agent's sponsor. The pages pass `businessPerson`; an agent under a
 * Business reads that a named person decides, and not who. */
export async function approverNames(rt: Runtime, refs: readonly string[], find = (id: string) => rt.options.people.person(id)): Promise<string> {
  const names = await Promise.all(refs.map(async ref => ref === 'role:owner' ? 'The owner' : ref === 'role:editor' ? 'An editor' : ref === 'sponsor' ? 'The person the agent works for'
    : ref.startsWith('person:') ? (await find(ref.slice(7)))?.name ?? 'A named person' : words(ref)))
  return [...new Set(names)].join(', ')
}

/** From the loosest answer to the strictest, as policy/decide.ts orders them. */
const strict = Object.keys(answers)
const towards: Record<string, string> = { internal: 'inside the company', known: 'to somebody this company already deals with', new: 'to somebody new to this company', public: 'to the public' }
/** When a rule applies: "to somebody new to this company, up to 3 recipients a day". */
function ruleScope(rule: Rule, cls: ClassId, agents: ReadonlyMap<string, string>): string {
  const [one, many] = measures[classDefinition(cls).measure] ?? []
  const limit = (max: NonNullable<Rule['max']>) => typeof max === 'number' ? `up to ${max.toLocaleString('en')} ${max === 1 ? one : many}` : `up to ${max.amount.toLocaleString('en')} ${max.currency} as this app counts it`
  return [...(rule.specialist === undefined ? [] : [`for the ${rule.specialist} specialist`]), ...(rule.agent === undefined ? [] : [`for ${agents.get(rule.agent) ?? 'an agent not seen here'}`]),
    ...(rule.counterparty === undefined ? [] : [towards[rule.counterparty]!]), ...(rule.direction === undefined ? [] : [rule.direction === 'widens' ? 'when it gives access' : 'when it removes access']),
    ...(rule.max === undefined ? [] : [`${limit(rule.max)} at once`]), ...(rule.max_per_day === undefined ? [] : [`${limit(rule.max_per_day)} a day`])].join(', ')
}
/** One answer per declared class, then each case in this app where the policy answers otherwise (policy/decide.ts picks the winner). */
export function policyAnswer(document: PolicyDocument, cls: ClassId, seed: string, agents: ReadonlyMap<string, string>, said = answers): string {
  const counts = (max: Rule['max']) => max === undefined || (typeof max === 'number') !== monetary(cls)
  const facts: readonly string[] = classDefinition(cls).facts, known = (rule: Rule) => (['counterparty', 'direction'] as const).every(field => rule[field] === undefined || facts.includes(field))
  const rules = document.rules.filter(rule => (rule.class === cls || rule.class === '*') && (rule.seed === undefined || rule.seed === seed) && counts(rule.max) && counts(rule.max_per_day) && known(rule))
  const score = (rule: Rule) => scopeFields.filter(field => rule[field] !== undefined).length
  const beats = (a: Rule, b: Rule) => score(a) > score(b) || score(a) === score(b) && strict.indexOf(a.do) > strict.indexOf(b.do)
  const everywhere = rules.filter(rule => scopeFields.every(field => field === 'seed' || rule[field] === undefined))
  const named = everywhere.filter(rule => rule.class === cls)
  const plain = (named.length ? named : everywhere).reduce<Rule | undefined>((best, rule) => !best || beats(rule, best) ? rule : best, undefined)
  if (!plain) return rules.length ? 'Custom rules' : 'Not answered'
  const others = rules.filter(rule => beats(rule, plain) && (!named.length || rule.class === cls))
  const differ = others.filter(rule => rule.do !== plain.do)
  const cases = others.filter(rule => differ.includes(rule) || differ.some(other => score(other) < score(rule)))
  return [said[plain.do], ...cases.map(rule => `${sentence(ruleScope(rule, cls, agents))}: ${said[rule.do]}`)].join('. ') + (cases.length ? '.' : '')
}
/** Said in the same line where the door itself still asks before a customer send that the policy lets go. */
const asksFirst = { first: 'The first of each kind of message to a customer waits for the owner, until they give that kind a lasting yes.', each: 'Some kinds of message to a customer wait for the owner every time.' }
export const withAsks = (answer: string, asks: { first: boolean; each: boolean }) => !asks.first && !asks.each ? answer
  : [answer.replace(/\.$/, ''), ...(asks.first ? [asksFirst.first] : []), ...(asks.each ? [asksFirst.each] : [])].join('. ').replace(/\.\. /g, '. ')

// A completed call can return an unresolved outcome. Only the tool knows
// what its result means for a payment, delivery or other external effect.
// So these say that the app carried out the request, which can also mean that it planned
// the act for later, never that something was sent or paid.
const approved = 'Approved. The app carried out the request'
/** Where the tool does say it, in its own sentence. */
export const approvedDid = (did: string) => `Approved. ${did}`
const planned = 'Approved, for a later time'
const tooLate = 'The yes came too late. Nothing was done'
const running = 'Approved. The action is running'
const look = 'It may have been sent or saved. Do not repeat it or ask the agent to repeat it. Keep the original request, key and arguments. Check the app’s records, audit log and any service involved.'
const uncertain = `Approved, but the app cannot say what came of it. ${look}`
const failed = `The call stopped after it started. ${look}`
const neverStarted = 'The app failed before this started. Nothing ran.'
const savedOnce = 'Approved. The app saved this change once, but lost the rest of its answer. Do not repeat it.'

/** Owner status for an approval: what happened, in a few words. */
export function approvalStatus(state: string, code: string | null, waiting: boolean, eligible: boolean, { started = true, did, changed, planned: later, late, unconfirmed }: { started?: boolean; did?: string | null; changed?: string[]; planned?: object; late?: string; unconfirmed?: { saved?: boolean } } = {}): string {
  if (state === 'pending') return waiting ? 'Waiting for your decision' : eligible ? 'Waiting for other approvers' : 'Waiting for an approver'
  if (state === 'executing') return running
  if (state === 'uncertain') return unconfirmed?.saved ? savedOnce : uncertain
  if (state === 'executed') return did ? approvedDid(did) : later ? planned : approved
  if (state === 'rejected') return 'Declined'
  if (state === 'expired') return 'Expired'
  if (state !== 'refused') return words(state)
  if (late) return tooLate
  if (!started) return code && !['execution_failed', 'approval_interrupted'].includes(code) && knownReason(code) ? `Refused: ${reason(code)}. Nothing ran.` : neverStarted
  if (code === 'execution_failed' || code === 'output_invalid') return failed
  const moved = changed && `Changed after this was asked: ${changed.join(', ')}`
  // Where policy refused what changed, the owner reads both.
  if (code === 'policy_blocked' || code === 'company_policy_denied') return `Refused: ${reason(code)}${moved ? `. ${moved}` : ''}`
  // A code without words here is the tool's own. The page shows what the tool said, and never the code.
  return moved ? `Refused. ${moved}` : code && knownReason(code) ? `Refused: ${reason(code)}` : 'The app refused this'
}

/** Why nobody was asked: the owner's lasting yes to a kind of send, in the tool's words, or the rule of the policy that let it go. A rule
 * named after its class is the policy's plain answer for it. */
export function ranUnasked({ standing_approval, rules }: { standing_approval?: string; rules: Array<{ class: string; rule: string | null }> }, kind?: string | null): string {
  if (standing_approval) return `Ran without asking, on the owner’s lasting yes${kind ? `: ${kind.replace(/\.$/, '')}` : ''}`
  const named = [...new Set(rules.flatMap(({ class: cls, rule }) => rule && rule !== cls ? [rule] : []))]
  return `${unasked}${named.length ? ` (${named.length === 1 ? 'rule' : 'rules'} ${named.join(', ')})` : ''}`
}
const unasked = 'Ran without asking, as the policy allows'

/** Who made what no rule of the policy was asked about. */
const makers: Record<string, string> = { owner: decisions.owner!, agent: 'Taken back by the agent that asked for it. Nothing ran.' }
/** One quiet line for an audit row: decision and outcome, with the refusal reason. `reads`: the call could only read. */
export function activityOutcome({ decision, outcome, code, started, uncertain: unclear }: Pick<AuditRow, 'decision' | 'outcome' | 'code' | 'started' | 'uncertain'>, reads = false): string {
  if (code === 'approval_executing') return running
  if (code === 'approval_uncertain') return uncertain
  if (code === 'approval_rejected') return 'Declined'
  if (started === false && code === 'execution_failed') return neverStarted
  if (outcome === 'failed' || code === 'execution_failed' || code === 'output_invalid') return reads ? 'The app failed while it read this. Nothing was changed.' : failed
  if (code === 'call_in_progress') return 'Sent again while an earlier call with the same key had no outcome. This one did not run'
  if (unclear) return `${code && knownReason(code) ? `The call stopped: ${reason(code)}` : 'The app cannot say what came of this'}. ${look}`
  if (outcome === 'refused' || outcome === 'replayed' && code) {
    if (code === 'approval_required' || code === 'review_required' || code === 'policy_blocked' || code === 'company_policy_denied') {
      const rule = code === 'approval_required' ? 'Approval rules' : code === 'review_required' ? 'Review rules' : 'Company policy'
      return `${rule} blocked this call. Check any earlier request separately.`
    }
    return `Call refused (${code ? reason(code) : 'no reason recorded'})`
  }
  // A repeat can still be pending. The audit records no delivery acknowledgment.
  if (outcome === 'replayed') return 'Repeated request'
  if (outcome === 'pending') return 'Waiting for approval'
  if (outcome === 'done') return decision in makers ? makers[decision]! : decision === 'approval' ? approved : decision === 'review' ? 'Ran, for you to review' : unasked
  return words(outcome)
}

/** What a yes covers, beside the button that gives it, and what is left of it afterwards. */
export const approvalScope = {
  before: 'Approve covers only this request. The agent gets no lasting permission: the policy decides every later request again.',
  beforeTicked: 'Approve covers this request and any you tick below. The agent gets no lasting permission: the policy decides every later request again.',
  after: 'This approval is saved. It covered this one request and lets nothing else run, so there is nothing to take back. The policy decides every later request again.',
}
/** The two answers to a first send, what each covers and how it ends. */
export const standingScope = {
  standing: 'Covers this one and later ones of this kind, from any of your agents, without asking. It ends when you take it back on Agents.',
  once: 'Covers only this one. The next one of this kind asks you again, unless company policy or a lasting yes decides it.',
  ticked: 'A yes to one you tick below covers only that one.',
  policy: 'Company policy decides each later one, so a yes here covers only this one.',
  each: 'Every one of this kind asks you, so a yes covers only this one.',
  afterOnce: 'Your yes covered this one only, and it is saved. It lets no later one of this kind run.',
  afterStanding: 'Later ones of this kind go out without asking.',
  afterTakenBack: 'Your yes covered this one. The lasting yes given with it was taken back, so it lets no later one of this kind run.',
}
export const standingOver: Record<string, string> = {
  policy_blocked: 'Company policy now blocks this action, so it cannot be approved. You can decline it.',
  policy_unset: 'Company policy has no answer for this action yet, so it cannot be approved now.',
  limit_used_up: 'The limit company policy sets is used up for today, so a yes cannot carry this out now. The request keeps waiting.',
  company_policy_unavailable: 'The app could not check company policy just now, so it cannot be approved. The request keeps waiting. Reload to try again.',
  approval_evidence_changed: 'Company policy now asks somebody else for this, so your yes cannot carry it out. You can decline it.',
}

/** Where a tool names no `text`, an item with a line break or of some length can be the words that go out. */
export const mayBeWords = ({ text }: ApprovalSummary, item: string) => text === undefined && (item.trim().includes('\n') || item.length > 160)
const RECORD_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
/** A label as the page shows it: whole, except that the id of the request's own record moves to the details where the label ends with it in
 * brackets. Any other text in brackets is the tool's. Where the tool names no `text` a label can be what goes out, so then it keeps the id too. */
export function shownLabel(label: string, { target, text }: ApprovalSummary): string {
  const end = target?.id && RECORD_ID.test(target.id) ? ` (${target.id})` : ''
  return end && text !== undefined && label.endsWith(end) ? label.slice(0, -end.length) : label
}

/** Whom a request's words go to: its recipients, or the one address the tool names. */
export const addressees = (summary: ApprovalDisplaySummary): string[] => 'arguments' in summary || 'uri' in summary ? [] : summary.recipients ?? (summary.target?.email ? [summary.target.email] : [])
/** Refusals with words of their own above. For any other code the page shows what the tool said. */
export const knownReason = (code: string) => Object.hasOwn(reasons, code)

export const retirementNotice = 'The policy still names an erased person. Choose a replacement before their approvals can proceed.'
