import { classDefinition, type ClassFacts, type ClassId, type Measure } from './policy/catalogue.ts'
import { canonical, monetary } from './policy/document.ts'
import { refused } from './answers.ts'
import { classify, context, digest, livePrincipal, summary } from './execution.ts'
import { savedPrincipal } from './principal.ts'
import { savedTool } from './resource-tool.ts'
import type { SavedApproval } from './approvals.ts'
import { heldDigest, type StandingKind } from './standing.ts'
import type { ApprovalDisplaySummary, ClassAndFacts, Runtime, ToolContext, ToolDefinition } from './types.ts'
import { visible } from './visible-text.ts'

type Args = Record<string, unknown>
/** At most this many records can hold up one request. */
const MOST = 100

/** Only plain data has a digest that follows its content: a Map, a Set, bytes or a class instance would always look the same. */
function plain(_key: string, value: unknown) {
  if (typeof value === 'function' || typeof value === 'symbol') throw new Error('reads_invalid')
  if (value && typeof value === 'object' && !Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Error('reads_invalid')
  return value
}
/** The records this call rests on, as the tool names them, each as a digest of what it says now. Undefined: the tool names none. */
export async function requestReads(tool: ToolDefinition, args: Args, ctx: ToolContext): Promise<Record<string, string> | undefined> {
  if (!tool.reads) return undefined
  const records = Object.entries(await tool.reads(args, ctx) ?? {})
  if (!records.length || records.length > MOST || records.some(([name, value]) => !name.trim() || name.length > 200 || value === undefined)) throw new Error('reads_invalid')
  return Object.fromEntries(await Promise.all(records.map(async ([name, value]) => [name, await digest(JSON.parse(JSON.stringify(value, plain)))])))
}

/** Whether what a waiting request rests on still says what it said when a person was asked. A tool that names its records is held to
 * those. Any other is held to the revision the agent sent, which can cover more than this request. `lapsed` holds the fields of the
 * refusal. The revision is read before the records, so a write bound to it also binds them. */
export async function sinceAsked(tool: ToolDefinition, saved: SavedApproval, args: Args, ctx: ToolContext): Promise<{ revision?: string | number | null; lapsed?: Record<string, unknown> }> {
  const asked = saved.expected_revision
  const revision = tool.revision && (saved.reads || asked !== undefined) ? await tool.revision(args, ctx) : undefined
  const current = revision === undefined ? {} : { current_revision: revision }
  if (saved.reads) {
    const now = await requestReads(tool, args, ctx) ?? {}, was = saved.reads
    const changed = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(name => was[name] !== now[name])
    return { revision, ...(changed.length ? { lapsed: { changed, ...current } } : {}) }
  }
  return { revision, ...(tool.revision && asked !== undefined && revision !== asked ? { lapsed: { asked_revision: asked, ...current } } : {}) }
}

/** When the tool says that this call stops being of use, in epoch milliseconds. Null: it names no time. */
export async function endOf(tool: ToolDefinition, args: Args, ctx: ToolContext): Promise<number | null> {
  const ends = await tool.ends?.(args, ctx) ?? null
  if (ends === null) return null
  const time = typeof ends === 'string' && /T.*(?:Z|[+-]\d\d:?\d\d)$/.test(ends) ? Date.parse(ends) : NaN
  if (Number.isNaN(time)) throw new Error('ends_invalid')
  return time
}
/** What the tool wants read beside a waiting request now, in one line. */
export async function noticeOf(tool: ToolDefinition, args: Args, ctx: ToolContext): Promise<string | null> {
  const said = await tool.notice?.(args, ctx)
  return typeof said === 'string' && said.trim() ? visible(said.replace(/\s+/g, ' ').trim()) : null
}

/** The same for the page and its API. `unknown`: the tool could not say, and the person reads that instead of nothing. */
export async function waitingNotice(rt: Runtime, saved: SavedApproval): Promise<{ notice?: string; notice_unknown?: true }> {
  const tool = savedTool(rt, saved.tool, saved.args!)
  if (!tool?.notice) return {}
  const principal = await livePrincipal(rt, savedPrincipal(saved.principal, saved.door))
  try {
    const notice = principal && await noticeOf(tool, saved.args!, context(rt, principal, saved.door, []))
    return notice ? { notice } : {}
  } catch { return { notice_unknown: true } }
}

/** An approved read that saved only its acknowledgement has no answer to hold a later read to. What the person was shown, the
 * record it is about, a revision the agent sent and the facts must still be the same. */
export async function stillAsShown(tool: ToolDefinition, saved: SavedApproval, args: Args, ctx: ToolContext) {
  const shown = { ...await summary(tool, args, ctx), ...(saved.evidence.company_policy ? { company_policy: saved.evidence.company_policy } : {}) }
  if ((await sinceAsked(tool, saved, args, ctx)).lapsed || !factsSince(saved.classes, await classify(tool, args, ctx), true).stand ||
      await heldDigest(shown) !== saved.summary_sha256) throw refused('approval_evidence_changed')
}

const parts: Record<string, string> = { text: 'the words', target: 'the record it is about', nativeTarget: 'the record it is about', uri: 'the record it is about', recipients: 'the recipients',
  amount: 'the amount', payee: 'the payee', role: 'the role', items: 'the details', arguments: 'the details', company_policy: 'the company policy that applies' }
const factParts: Record<string, string> = { currency: 'the currency', counterparty: 'who it goes to', direction: 'whether it gives or removes access', provider: 'the provider', step: 'the step',
  setting: 'the setting', kind: 'the kind of information', service: 'the service' }
const counts: Record<Measure, string> = { items: 'how many items it covers', recipients: 'how many people it reaches', people: 'how many people it is about', records: 'how many records it covers',
  calls: 'how many steps it takes', amount: 'the amount', value: 'the amount' }

/** Whether a yes given on `was` still covers `now`. An amount is money a person agreed to: it stays exactly as shown. A count follows the
 * world while a request waits: it may fall, and for work, messages and reading it may grow by one or by a tenth. One named person or
 * record stays one, unless it goes to the public. What deletes, gives access or changes a service never covers more. */
function countStands(cls: ClassId, was: ClassFacts, now: ClassFacts): boolean {
  if (was.measure === now.measure) return true
  if (monetary(cls)) return false
  if (now.measure < was.measure) return now.measure > 0
  return ['standard', 'external', 'sensitive'].includes(cls) && (was.measure > 1 || now.counterparty === 'public') && now.measure - was.measure <= Math.max(1, Math.floor(was.measure / 10))
}
/** Which facts are different now, in words and without their content, and whether they are still what the person said yes to. */
function factsSince(was: ClassAndFacts[], now: ClassAndFacts[], exact: boolean): { moved: string[]; stand: boolean } {
  const before = new Map(was.map(item => [item.class, item.facts])), moved = new Set<string>()
  let stand = before.size === now.length && now.every(item => before.has(item.class))
  if (!stand) moved.add('the kind of action')
  for (const { class: cls, facts } of now) {
    const old = before.get(cls)
    if (!old) continue
    if (old.measure !== facts.measure) { moved.add(counts[classDefinition(cls).measure]); stand &&= !exact && countStands(cls, old, facts) }
    const { measure: _was, ...said } = old as unknown as Record<string, unknown>, { measure: _now, ...says } = facts as unknown as Record<string, unknown>
    for (const key of Object.keys({ ...said, ...says })) if (said[key] !== says[key]) { moved.add(factParts[key] ?? key); stand = false }
  }
  return { moved: [...moved], stand }
}

/** What moved between the question and now, always against what the person was asked, so that small steps never add up. `ended`: the yes
 * does not cover it any more, with the parts that changed as the fields of the refusal. Otherwise the yes stands where policy, decided
 * again on today's facts, still accepts it. `moved` names those facts. The digest binds every part of what was shown, and the kind of a
 * first send where it has one. */
export async function sinceShown(saved: SavedApproval, shown: ApprovalDisplaySummary, classes: ClassAndFacts[], kind?: StandingKind): Promise<{ moved: string[]; ended?: { changed?: string[] } }> {
  // A fixed read is collected later against these same facts, so they stay exactly as they were.
  const { moved, stand } = factsSince(saved.classes, classes, !!saved.evidence.fixedRead)
  if (stand && await heldDigest(shown, kind) === saved.summary_sha256) return { moved }
  const was = saved.summary as Record<string, unknown>, now = JSON.parse(JSON.stringify(shown)) as Record<string, unknown>
  const changed = [...new Set([...Object.keys({ ...was, ...now }).filter(key => canonical(was[key] ?? null) !== canonical(now[key] ?? null)).map(key => parts[key] ?? key), ...stand ? [] : moved])]
  // Every part reads the same, so an update of the app gave this kind other words.
  return { moved, ended: { changed: changed.length ? changed : ['how this app describes this kind of action, in an update'] } }
}
/** The same question about facts alone, once the call is under way. */
export const factsStand = (saved: SavedApproval, classes: ClassAndFacts[]) => factsSince(saved.classes, classes, !!saved.evidence.fixedRead).stand
