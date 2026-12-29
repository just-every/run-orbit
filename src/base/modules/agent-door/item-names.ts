import type { approvalView } from './approvals.ts'
import { actionName, amountText, moneyDisplay, shownLabel, words } from './page-words.ts'
import type { ApprovalDisplaySummary, PreparedBy, Runtime } from './types.ts'

type Approval = ReturnType<typeof approvalView>

/** What the pages call a request, in a list and in a sentence. */
export const uriOf = (summary: ApprovalDisplaySummary | undefined) => summary && 'uri' in summary ? summary.uri : undefined
export const attribution = ({ prepared_by: by }: { prepared_by: PreparedBy | { agent: string; for: string } }) =>
  typeof by.agent === 'string' ? `${by.agent} for ${by.for}` : `${by.agent.name} for ${typeof by.for === 'string' ? by.for : by.for.name}`

/** An id that says nothing to a person, unlike a page's address or an invoice number. */
const opaque = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || /(?=[a-z]*\d)[0-9a-z]{16,}/i.test(id) && !id.includes('/')
/** The action with the name its record has here: "Send a reply: Ada Example". Recent activity shows an owner or editor as much. */
export function knownName(rt: Runtime, item: Approval): string {
  const name = item.summary && 'target' in item.summary ? item.summary.target?.name : undefined
  return actionName(rt, item.tool, uriOf(item.summary)) + (name ? `: ${name}` : '')
}
/** The same for whoever may read the request: without a name, the address or the id the tool gives, where that tells a person something. */
export function itemName(rt: Runtime, item: Approval): string {
  const target = item.summary && 'target' in item.summary ? item.summary.target : undefined
  const about = target?.name ?? target?.email ?? (target?.id && !opaque(target.id) ? target.id : undefined)
  return actionName(rt, item.tool, uriOf(item.summary)) + (about ? `: ${about}` : '')
}

const clip = (text: string) => { const line = text.trim().split('\n')[0]!; return line.length > 80 ? line.slice(0, 79) + '…' : line }
/** Everything a request says about itself, what tells a person most first. */
function details(rt: Runtime, { summary, tool }: Approval): string[] {
  if (!summary) return []
  const native = summary.nativeTarget ? [`${words(summary.nativeTarget.kind)} ${summary.nativeTarget.id}`] : []
  if ('uri' in summary) return [summary.uri, ...native]
  if ('arguments' in summary) return [...Object.entries(summary.arguments).filter(([, value]) => typeof value === 'string' || typeof value === 'number').map(([key, value]) => clip(`${words(key)} ${value}`)), ...native]
  const { amount, payee, recipients = [], role, text, items = [], target } = summary
  return [...amount ? [amountText(amount.value, amount.currency, moneyDisplay(rt, tool)?.summary)] : [], ...payee ? [payee] : [], ...recipients.length ? [clip(`to ${recipients.join(', ')}`)] : [], ...role ? [role] : [],
    ...text ? [`“${clip(text)}”`] : [], ...items.map(item => clip(shownLabel(item, summary))), ...target?.id ? [`ID ${target.id}`] : [], ...native]
}
/** One name for each request of a list. Where several would read the same, each also says the first thing that only it is about. */
export function itemNames(rt: Runtime, items: readonly Approval[]): Map<string, string> {
  const alike = new Map<string, Approval[]>()
  for (const item of items) { const name = itemName(rt, item); alike.set(name, [...alike.get(name) ?? [], item]) }
  return new Map([...alike].flatMap(([name, group]) => {
    if (group.length === 1) return [[group[0]!.id, name] as const]
    const said = group.map(item => details(rt, item))
    return group.map((item, index) => [item.id, `${name} (${said[index]!.find(detail => said.every((other, at) => at === index || !other.includes(detail))) ?? `request ${item.id.slice(0, 8)}`})`] as const)
  }))
}
