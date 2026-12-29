import { actionName, addressees, amountText, mayBeWords, moneyDisplay, words } from './page-words.ts'
import type { SavedApproval } from './approvals.ts'
import type { ApprovalSummary, ClassAndFacts, PolicyState, Runtime } from './types.ts'
import { matchesRef } from './people.ts'
import { document_sha256 } from './policy/document.ts'
import { CATALOGUE } from './policy/catalogue.ts'
import { kindWords, ownerId } from './standing.ts'
import { readable } from './resource-tool.ts'
import { visible } from './visible-text.ts'

/** What the owner's Business needs to put a waiting request on their Today. It tells whom the request belongs to and what it was
 * opened under, and holds no words of the request. CONTRACT: ADOPTING.md, "Show waiting requests in the Business". */
export interface BusinessRequest {
  business: string; owner: string; installation: string; native_owner: string; actor: string
  tool: string; rule: string; id: string; decision: string; summary_sha256: string; effect: string; url: string; expires_at: string
  policy: { catalogue: string; revision: number; sequence: number; digest: string }
  classes: ClassAndFacts[]
}
/** What the agent carries there. Nobody has said yes yet, so it learns the classes and not what was measured, as in every held
 * answer. The Business reads the facts for the owner with its signed pull. */
export type CarriedRequest = Omit<BusinessRequest, 'classes'> & { classes: Array<{ class: ClassAndFacts['class']; facts: Record<string, never> }> }
export const carried = (request: BusinessRequest): CarriedRequest => ({ ...request, classes: request.classes.map(({ class: cls }) => ({ class: cls, facts: {} })) })
/** The tool of the owner's Business that takes it. This app has no such tool, and an agent has it only while it is connected to that Business. */
export const BUSINESS_REQUEST_TOOL = 'native_approval.reference'

const RULE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$/
/** Built once, as the request opens. Null: no Business asked, or somebody other than its owner has to answer. */
export async function businessRequest(rt: Runtime, id: string, saved: SavedApproval, state: PolicyState): Promise<BusinessRequest | null> {
  const authority = saved.businessAuthority, { principal } = saved
  if (saved.door !== 'mcp' || principal.source !== 'business' || !authority || !state.document || !state.revision || state.seq === null || saved.revision !== state.revision) return null
  const owner = await ownerId(rt, principal.person)
  if (owner !== authority.subject || saved.approvers.length !== 1 || !await matchesRef(rt, principal.person, principal.person.id, saved.approvers[0]!)) return null
  const rule = saved.result.decision?.classes.find(item => item.do === 'approval')?.rule ?? saved.evidence.company_policy?.rule
  return { business: authority.business, owner, installation: authority.installation, native_owner: principal.person.id, actor: principal.agent.id,
    tool: saved.tool, rule: rule && RULE.test(rule) ? rule : 'tool-rule', id, decision: saved.decision_id, summary_sha256: saved.summary_sha256,
    effect: saved.standing?.fingerprint ?? saved.digest, url: `${rt.options.origin}/agents/approvals/${id}`, expires_at: saved.expires_at,
    policy: { catalogue: CATALOGUE, revision: state.revision, sequence: state.seq, digest: await document_sha256(state.document) }, classes: saved.classes }
}

const size = (text: string) => new TextEncoder().encode(JSON.stringify(text)).byteLength
/** As much of the text as fits, whole characters only. */
function cut(text: string, chars: number, bytes: number): string {
  let kept = text.slice(0, chars)
  while (size(kept) > bytes) kept = kept.slice(0, Math.floor(kept.length * Math.min(0.95, bytes / size(kept))))
  return /[\ud800-\udbff]$/.test(kept) ? kept.slice(0, -1) : kept
}

/** The sentence on what a lasting yes covers. The Business refuses a whole answer over one that is longer. */
export const kindLine = (words: string) => {
  const kept = cut(words, 399, 2_400)
  return kept === words ? words : kept + '…'
}

/** The request in the tool's own words, as its approval page shows it: the act, whom it is for and exactly what goes out. Characters
 * that show nothing or change the reading direction are written out here too (visible-text.ts): the owner may say yes to these words. */
export function describeRequest(rt: Runtime, saved: SavedApproval) {
  const { summary } = saved, shown = 'arguments' in summary || 'uri' in summary ? {} : summary
  const { target, amount, payee, role, items = [] } = shown
  // A line here is cut at 1000 characters, so what may be the words of a tool that names no `text` goes in the longer field.
  const texts = [...(shown.text === undefined ? [] : [shown.text]), ...items.filter(item => mayBeWords(shown, item))]
  const labels = items.filter(item => !mayBeWords(shown, item))
  const facts = [...labels, ...(amount ? [`Amount: ${amountText(amount.value, amount.currency, moneyDisplay(rt, saved.tool)?.summary)}`] : []),
    ...(payee ? [`Payee: ${payee}`] : []), ...(role ? [`Role: ${role}`] : []), ...('uri' in summary ? [`Record: ${summary.uri}`] : []),
    ...('arguments' in summary ? Object.entries(summary.arguments).map(([key, value]) => `${words(key)}: ${typeof value === 'string' ? value : JSON.stringify(value)}`) : [])]
  let more = false
  const fit = (list: string[], chars: number, room: number) => {
    const kept: string[] = []
    for (const item of list.filter(item => item.trim()).map(visible)) {
      const line = cut(item, chars, room)
      if (line !== item) more = true
      if (kept.length === 50 || !line.trim()) { more = true; break }
      kept.push(line); room -= size(line)
    }
    return kept
  }
  const text = fit([texts.join('\n\n')], 30_000, 32_000)[0], lines = fit(facts, 1000, 12_000)
  const to = fit(addressees(summary), 320, 8_000), subject = fit([target?.name ?? ''], 300, 1_800)[0]
  const allows = saved.standing && kindWords(rt, saved.standing.surface)
  return { title: cut(actionName(rt, saved.tool, 'uri' in summary ? summary.uri : undefined), 120, 720), ...(subject ? { subject } : {}), ...(to.length ? { to } : {}), ...(text ? { text } : {}),
    ...(lines.length ? { lines } : {}), ...(more ? { more: true } : {}), ...(allows ? { allows: kindLine(allows) } : {}) }
}

export type OwnerReads = ReturnType<typeof describeRequest>
/** The agent sent these words itself, so a held answer does not have to repeat all of them. */
const REPEATS = 2_000
/** The same words for the agent that asked. The tool may have looked up a name, an amount or a warning that this agent may not see, so it
 * reads back only the values it sent. `more` says that the person reads something it does not. A tool that says so tells it everything. */
export function ownerReads(rt: Runtime, saved: SavedApproval): OwnerReads {
  const { summary } = saved, whole = rt.tools.find(tool => tool.name === saved.tool)?.summaryForAgent || 'arguments' in summary || 'uri' in summary
  let hidden = false, told = saved
  if (!whole) {
    const same = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase(), sent = new Set<unknown>()
    const collect = (value: unknown) => {
      if (value && typeof value === 'object') Object.values(value).forEach(collect)
      // A whole file is no line that a person reads.
      else if (typeof value !== 'string') sent.add(value)
      else if (value.length <= 100_000) sent.add(same(value))
    }
    collect(saved.args)
    const own = <T>(value: T): T | undefined => {
      if (value === undefined || sent.has(typeof value === 'string' ? same(value) : value)) return value
      hidden = true
      return undefined
    }
    const ownList = (list?: string[]) => list?.filter(item => own(item) !== undefined)
    const { text, target, recipients, amount, payee, role, items } = summary as ApprovalSummary
    // An amount without its currency would be a different amount.
    const money = amount && own(amount.value) !== undefined && own(amount.currency) !== undefined ? amount : undefined
    const kept: ApprovalSummary = { text: own(text), target: { name: own(target?.name), email: own(target?.email) }, recipients: ownList(recipients),
      amount: money, payee: own(payee), role: own(role), items: ownList(items) }
    told = { ...saved, standing: undefined, summary: kept }
    hidden ||= !!saved.standing
  }
  const { text, ...reads } = describeRequest(rt, told), short = text && cut(text, REPEATS, REPEATS * 4)
  // A kind of record that is not on this connection's list keeps its name from the agent.
  const unlisted = 'uri' in summary && !readable(rt, saved.principal).some(({ name }) => name === reads.title)
  return { ...reads, ...(unlisted ? { title: actionName(rt, saved.tool) } : {}), ...(short ? { text: short } : {}), ...(hidden || unlisted || short !== text ? { more: true } : {}) }
}
