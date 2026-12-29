import { approvalView, type ApprovalMark, type ApprovalRecord } from './approvals.ts'
import { attribution, knownName } from './item-names.ts'
import { closeDead } from './lapsed-requests.ts'
import { escape, shell, time, zone } from './page-frame.ts'
import { approvalStatus, businessPerson } from './page-words.ts'
import { businessRole } from './people.ts'
import type { Person, Runtime } from './types.ts'

type Approval = ReturnType<typeof approvalView>

/** An owner or editor reads in Recent activity that each request was made, by whom and how it stands. So these pages may also tell them
 * who decides. Nobody else learns from them that a request exists. */
export const seesRequests = (rt: Runtime, person: Person) => ['owner', 'editor'].includes(businessRole(rt.options.people, person) as string)

const listed = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'somebody else'
/** Whose answer a request still needs. */
async function missing(rt: Runtime, item: Approval): Promise<string> {
  const open = item.approvers.filter(ref => !(item.approvals as ApprovalMark[]).some(mark => mark.ref === ref))
  return listed([...new Set(await Promise.all(open.map(async ref => ref === 'role:owner' ? 'the owner' : ref === 'role:editor' ? 'an editor' : ref === 'sponsor' ? item.prepared_by.for.name
    : (await businessPerson(rt)(ref.replace(/^person:/, '')))?.name ?? 'a named person')))])
}

const GROUPS = 5, LINKS = 3
/** For somebody with nothing to answer: how many requests wait, and for whom. */
export async function waitingElsewhere(rt: Runtime, hidden: readonly Approval[]): Promise<string> {
  const groups = new Map<string, Approval[]>()
  for (const item of hidden) if (item.state === 'pending') {
    const key = JSON.stringify([item.approvers, (item.approvals as ApprovalMark[]).map(mark => mark.ref), item.approvers.includes('sponsor') && item.prepared_by.for.id])
    groups.set(key, [...groups.get(key) ?? [], item])
  }
  const shown = [...groups.values()].sort((a, b) => b.length - a.length), rest = shown.splice(GROUPS).flat().length
  const wait = (count: number) => `${count} ${count === 1 ? 'request waits' : 'requests wait'}`
  const lines = await Promise.all(shown.map(async items => `${wait(items.length)} for ${escape(await missing(rt, items[0]!))}: ${items.slice(0, LINKS)
    .map(item => `<a href="/agents/approvals/${escape(encodeURIComponent(item.id))}">${escape(knownName(rt, item))}</a>`).join(', ')}${items.length > LINKS ? ` and ${items.length - LINKS} more` : ''}`))
  if (rest) lines.push(`${wait(rest)} for other people`)
  return lines.length ? `<ul class="items" data-approvals-elsewhere>${lines.map(line => `<li>${line}</li>`).join('')}</ul>` : ''
}

/** The page of a request that somebody else answers: who that is and how it stands, without what it says. Null for whoever may not know. */
export async function elsewherePage(rt: Runtime, person: Person, id: string): Promise<Response | null> {
  if (!seesRequests(rt, person)) return null
  const load = async () => { const row = await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(id).first<ApprovalRecord>(); return row && approvalView(rt, row) }
  let item = await load()
  if (item && await closeDead(rt, [item])) item = await load()
  if (!item) return null
  const pending = item.state === 'pending', who = pending ? await missing(rt, item) : '', target = item.summary && 'nativeTarget' in item.summary ? item.summary.nativeTarget : undefined
  const page = target && await rt.options.recordPage?.(target, person), found = page && (/^\/(?!\/)/.test(page) || page.startsWith('https://')) ? page : undefined
  const name = knownName(rt, item)
  return shell(rt, name, `<h1>${escape(name)}</h1><p class="lead">${escape(attribution(item))}</p><section aria-label="Request"><p class="state" data-approval-state="${escape(item.state)}" data-approval-elsewhere><strong>${pending ? `Waiting for ${escape(who)}`
    : escape(approvalStatus(item.state, item.code, false, false, { did: item.did }))}</strong>${pending ? ` · expires ${time(item.expires_at)}` : ''}</p><p>${pending ? `${escape(who.charAt(0).toUpperCase() + who.slice(1))} ${/ and /.test(who) ? 'decide' : 'decides'} about this one. `
    : ''}You are not one of the people who decide here, so this page does not show what the request says.</p><p><a href="${escape(found ?? '/app')}" data-approval-record>${found ? 'Open what it is about' : `Open ${escape(rt.options.name)}`}</a></p></section><p><a href="/agents">Open Agents</a></p>${zone}`, 403)
}
