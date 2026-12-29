import { everyCall, workStatus, type Asked, type Reading, type Work } from './activity.ts'
import type { AuditRow } from './audit.ts'
import { escape, shell, time, zone } from './page-frame.ts'
import { actionName, activityOutcome } from './page-words.ts'
import { businessRole } from './people.ts'
import { queueCursor } from './queue.ts'
import type { Person, Runtime } from './types.ts'

/** Every call, the agents' own reading included. The dashboard shows the latest work and folds the reading. */
export const ACTIVITY_PAGE = '/agents/activity'
const PER_PAGE = 50

const caller = (row: AuditRow) => row.tombstone ? 'Erased record' : row.agent.id ? `${row.agent.name} for ${row.sponsor.name}` : row.sponsor.name
const readStatus = (row: AuditRow) => row.outcome === 'done' || row.outcome === 'replayed' && !row.code ? 'Read' : activityOutcome(row, true)

function work(rt: Runtime, record: Work & Asked, status = workStatus): string {
  const row: AuditRow = JSON.parse(record.row)
  const name = escape(actionName(rt, row.tool, row.resource) + (record.item && !row.tombstone ? `: ${record.item}` : ''))
  return `<li><p class="row-title">${row.approval ? `<a href="/agents/approvals/${escape(encodeURIComponent(row.approval.id))}">${name}</a>` : name}</p><p class="meta">${escape(caller(row))} · ${escape(status(rt, record, row))} · ${record.state && record.unran ? `asked ${time(row.at)}${record.answered ? `, answered ${time(record.answered)}` : ''}` : time(row.at)}</p></li>`
}

/** The agents' own reading, folded: it repeats every few minutes and nobody has to act on it. */
function readingList(rt: Runtime, reading: Reading[]): string {
  if (!reading.length) return ''
  const total = reading.reduce((sum, entry) => sum + entry.count, 0)
  return `<details data-agents-reading><summary>Reading by agents: ${total.toLocaleString('en')} ${total === 1 ? 'time' : 'times'}</summary><ul class="stack">${reading.map(({ row: saved, count }) => {
    const row: AuditRow = JSON.parse(saved)
    return `<li><p class="row-title">${escape(actionName(rt, row.tool, row.resource))}</p><p class="meta">${escape(caller(row))} · ${escape(readStatus(row))} · ${count.toLocaleString('en')} ${count === 1 ? 'time' : 'times'}, last ${time(row.at)}</p></li>`
  }).join('')}</ul></details>`
}

export function activity(rt: Runtime, { work: records, reading }: { work: Array<Work & Asked>; reading: Reading[] }): string {
  return `<section aria-labelledby="activity-title"><h2 id="activity-title">Recent activity</h2>${records.length ? `<ul class="stack">${records.map(record => work(rt, record)).join('')}</ul>`
    : `<p class="muted">${reading.length ? 'Agents have only read so far.' : 'No agent activity yet.'}</p>`}${readingList(rt, reading)}${records.length || reading.length ? `<p><a href="${ACTIVITY_PAGE}" data-all-activity>See every call</a></p>` : ''}</section>`
}

/** GET /agents/activity: every call, the newest first, for an owner or editor. */
export async function activityPage(rt: Runtime, request: Request, person: Person): Promise<Response> {
  const role = businessRole(rt.options.people, person), title = 'Every call'
  if (role !== 'owner' && role !== 'editor') return shell(rt, title, `<h1>${title}</h1><p>Only an owner or editor can see this.</p><a href="/agents">Open Agents</a>`, 403)
  const before = queueCursor(new URL(request.url).searchParams, 'before')
  if (before === null) return shell(rt, title, `<h1>Invalid page</h1><a href="${ACTIVITY_PAGE}">Open the newest calls</a>`, 400)
  const found = await everyCall(rt, before || Number.MAX_SAFE_INTEGER, PER_PAGE + 1), shown = found.slice(0, PER_PAGE)
  const reads = new Set(rt.tools.filter(tool => tool.readOnly).map(tool => tool.name).concat('resources/read'))
  const status = (_: Runtime, record: Work, row: AuditRow) => reads.has(row.tool) && !row.approval ? readStatus(row) : workStatus(rt, record, row)
  const older = found.length > PER_PAGE ? `<p><a href="${ACTIVITY_PAGE}?before=${shown.at(-1)!.sequence}" data-older-activity>Older calls</a></p>` : ''
  return shell(rt, title, `<h1>${title}</h1><p class="lead">What agents asked of ${escape(rt.options.name)}, the newest first, with every read.</p><section aria-label="${title}">${shown.length
    ? `<ul class="stack">${shown.map(record => work(rt, record, status)).join('')}</ul>` : '<p class="muted">No calls here.</p>'}${older}</section><p><a href="/agents">Open Agents</a></p>${zone}`)
}
