import type { approvalView } from './approvals.ts'

type Approval = ReturnType<typeof approvalView>

const agentOf = (item: Approval) => typeof item.prepared_by.agent === 'string' ? item.prepared_by.agent : item.prepared_by.agent.id
/** The one thing a request is about, when the tool names it: its native record, else the summary's target id. */
function subject(item: Approval): string | null {
  const { summary } = item
  if (summary?.nativeTarget) return `${summary.nativeTarget.kind} ${summary.nativeTarget.id}`
  return summary && 'target' in summary && summary.target?.id ? summary.target.id : null
}

/** Waiting requests that the same agent followed with a later one for the same action on the same item, each with that
 * later request, or with the one that ran where one did. `items` are newest first. Both can still be decided: only a
 * person knows whether the later one replaces the earlier. */
export function overtaken(items: readonly Approval[]): Map<string, Approval> {
  const later = new Map<string, Approval>(), ran = new Map<string, Approval>(), found = new Map<string, Approval>()
  for (const item of items) {
    const about = subject(item)
    if (about === null || !['pending', 'executing', 'executed', 'uncertain'].includes(item.state)) continue
    const key = JSON.stringify([agentOf(item), item.tool, about]), newer = ran.get(key) ?? later.get(key)
    if (newer && item.state === 'pending') found.set(item.id, newer)
    if (!later.has(key)) later.set(key, item)
    if (item.state === 'executed' && !ran.has(key)) ran.set(key, item)
  }
  return found
}

/** The latest earlier request of the same agent for the same action whose outcome nobody knows, given a yes since `since`: on the same item
 * or to the same people, or one that no longer says which, because a finished request drops names and addresses. */
export function unclearBefore(items: readonly Approval[], current: Approval, since: number): Approval | undefined {
  const to = (item: Approval) => subject(item) ?? (item.summary && 'recipients' in item.summary && item.summary.recipients?.length ? JSON.stringify(item.summary.recipients) : null)
  const about = to(current), from = items.findIndex(item => item.id === current.id)
  return from < 0 ? undefined : items.slice(from + 1).find(item => item.state === 'uncertain' && item.tool === current.tool && agentOf(item) === agentOf(current)
    && [about, null].includes(to(item)) && Date.parse((item.approvals as Array<{ at: string }>).at(-1)?.at ?? '') > since)
}

/** Other requests of the same kind from the same agent that wait beside `current`, oldest first. */
export function alongside(items: readonly Approval[], current: Approval): Approval[] {
  const replaced = overtaken(items)
  return items.filter(item => item.state === 'pending' && item.id !== current.id && item.tool === current.tool &&
    agentOf(item) === agentOf(current) && !replaced.has(item.id) && replaced.get(current.id)?.id !== item.id).reverse()
}
