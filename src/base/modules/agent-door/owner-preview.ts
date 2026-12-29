import type { SavedApproval } from './approvals.ts'
import { factsSentence, moneyDisplay, words } from './page-words.ts'
import type { PressContent } from './native-press-wire.ts'
import { noticeOf } from './request-reads.ts'
import { kindWords } from './standing.ts'
import type { OwnerPreview, Runtime, ToolContext, ToolDefinition } from './types.ts'
import { visible, visibleJson } from './visible-text.ts'

const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const line = (value: string, limit: number) => text(value) && value.length <= limit && !/[\r\n\t]/.test(value) && visible(value) === value
const list = (value: string[]) => Array.isArray(value) && value.length > 0 && value.every(text)

/** Rebuild the allowed wire fields. Nothing else a tool returns (including its source binding) crosses the door. */
function whole(value: OwnerPreview['preview']): PressContent['preview'] | null {
  switch (value?.kind) {
    case 'article':
      return text(value.title) && typeof value.summary === 'string' && text(value.markdown)
        ? { kind: 'article', title: visible(value.title), summary: visible(value.summary), markdown: visible(value.markdown) } : null
    case 'reply':
      return list(value.to) && typeof value.subject === 'string' && text(value.text)
        ? { kind: 'reply', to: value.to.map(visible), subject: visible(value.subject), text: visible(value.text) } : null
    case 'other':
      return text(value.title) && list(value.lines) ? { kind: 'other', title: visible(value.title), lines: value.lines.map(visible) } : null
    default: return null
  }
}

/** Only the complete inputs to a read, or a simple act whose arguments are all present in its native summary.
 * Never turn a file sample, an id pointing at an unpublished draft, or a shortened list into a yes. */
function generic(tool: ToolDefinition, saved: SavedApproval): OwnerPreview | null {
  const s = saved.summary, title = tool.title, lines: string[] = []
  if (s.withheld || !text(title)) return null
  if (tool.readOnly) {
    lines.push(tool.description)
    if ('uri' in s) lines.push(s.uri)
    else if ('arguments' in s) {
      for (const [key, value] of Object.entries(s.arguments)) lines.push(`${words(key)}: ${visibleJson(JSON.stringify(value))}`)
    } else return null
  } else {
    if ('arguments' in s || 'uri' in s || tool.imports || tool.continuationItem ||
      saved.classes.some(({ class: cls }) => cls !== 'standard' && cls !== 'external')) return null
    const { target, recipients, items } = s
    if (s.amount || s.payee || s.role || !target || ![target.name, target.email].some(text)) return null
    const values = [target.id, target.name, target.email, s.text, ...recipients ?? [], ...items ?? []]
    if (Object.values(saved.args!).some(arg => !text(arg) || !values.includes(arg))) return null
    const send = saved.classes.find(item => item.class === 'external')
    if (send && (!text(s.text) || !list(recipients ?? []) || recipients!.length !== send.facts.measure)) return null
    if (target.name !== undefined) lines.push(target.name)
    if (target.email !== undefined && !recipients?.includes(target.email)) lines.push(target.email)
    if (target.id !== undefined) lines.push(`Record ID: ${target.id}`)
    if (recipients) lines.push(...recipients.map(to => `To: ${to}`))
    if (items) lines.push(...items)
    if (s.text !== undefined) lines.push(s.text)
  }
  if (s.nativeTarget) lines.push(`${words(s.nativeTarget.kind)}: ${s.nativeTarget.id}`)
  const action = 'uri' in s ? 'Allow read' : title
  return { action, preview: { kind: 'other', title, lines } }
}

/** Never use describeRequest's size-limited quote as an executable preview. A hook returning null is final. */
export async function ownerPreview(rt: Runtime, tool: ToolDefinition, saved: SavedApproval, ctx: ToolContext, standing: boolean) {
  const value = tool.ownerPreview ? await tool.ownerPreview(structuredClone(saved.args!), ctx, structuredClone(saved.summary)) : generic(tool, saved)
  if (!value || !line(value.action, 80) || value.source !== undefined && !text(value.source) ||
    value.notices !== undefined && (!Array.isArray(value.notices) || !value.notices.every(text))) return null
  const preview = whole(value.preview)
  if (!preview) return null
  const allows = standing && saved.standing ? kindWords(rt, saved.standing.surface) : null
  if (standing && (!allows || !line(allows, 400))) return null
  const now = await noticeOf(tool, saved.args!, ctx)
  const notices = [...now ? [now] : [], ...value.notices ?? [], ...saved.classes.map(entry => factsSentence(entry, moneyDisplay(rt, saved.tool)))]
  if (saved.returned) {
    notices.push(saved.returned.message)
    if (saved.returned.again_from) notices.push(`Available again from ${saved.returned.again_from}`)
  }
  if (!notices.every(text)) return null
  const content: PressContent = { action: value.action, preview, notices: notices.map(visible), ...allows ? { allows } : {} }
  return { content, source: value.source ?? null, guard: value.guard ?? null }
}
