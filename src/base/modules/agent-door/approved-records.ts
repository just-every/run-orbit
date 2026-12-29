/** Which of a read that is made again under its approval the approval still covers: the records it was given for. */
import { ToolRefusal } from './errors.ts'
import { validateSchema } from './json-schema.ts'
import { canonical } from './policy/document.ts'
import { count } from './schema-words.ts'
import type { CallNotice, CallResult, ToolDefinition } from './types.ts'

/** What the approved answer means can have changed, for instance by an end of consent. */
const ended = () => new ToolRefusal('approval_evidence_changed', 'Something was added or changed after this approval that can change what the approved answer means, such as a consent that was taken back. This approval no longer holds.',
  { next: 'Do not act on the earlier answer. Make the same call again without requestState: a person is asked again where the rules need it, and the new answer shows what was added.' }, { untrusted: false })
type Fields = Record<string, unknown>
const object = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value)
const structured = (value: unknown) => value !== null && typeof value === 'object'
const spaced = (key: string) => key.replace(/([a-z\d])([A-Z])/g, '$1_$2')
const label = (value: unknown) => object(value) ? ['id', 'uri', 'email'].map(key => value[key]).find(key => typeof key === 'string' || typeof key === 'number') : undefined
const identity = (value: unknown) => canonical(label(value) ?? value)

/** A number under such a name says which row it is. Any other number is a figure of the row. */
const NUMBERS_A_ROW = /(^|[_\s.-])(id|key|uri|url|number|no|nr|code|ref|year|quarter|month|week|day|date|time|at)$/i
/** What a row without a label says besides its figures: its texts, and the numbers that say which row it is. */
function wordsOf(row: unknown): string | undefined {
  if (!object(row) || label(row) !== undefined) return
  const words = (value: Fields): Fields => Object.fromEntries(Object.entries(value).flatMap<[string, unknown]>(([key, field]) => {
    if (object(field)) { const inner = words(field); return Object.keys(inner).length ? [[key, inner]] : [] }
    return typeof field === 'string' || typeof field === 'number' && NUMBERS_A_ROW.test(spaced(key)) ? [[key, field]] : []
  }))
  const said = words(row)
  return Object.keys(said).length ? canonical(said) : undefined
}
/** The rows whose words no other row of the same list has. */
function singled(rows: unknown[]) {
  const found = new Map<string, unknown>()
  for (const row of rows) {
    const words = wordsOf(row)
    if (words !== undefined) found.set(words, found.has(words) ? undefined : row)
  }
  return (words: string | undefined) => words === undefined ? undefined : found.get(words)
}

interface Left { records: number; rows: number; links: number }
/** How much an answer leaves out, and why. */
function leftOut({ records, rows, links }: Left): CallNotice | undefined {
  const parts = [
    ...(records ? [`${count(records, 'record')} added after the approval it was given under`] : []),
    ...(rows ? [`${count(rows, 'row')} new or changed since the approval`] : []),
    ...(links ? [`${count(links, 'link')} that the approved answer did not have`] : []),
  ]
  if (parts.length) return { message: `This answer leaves out ${parts.join(', and ')}. ${rows
    ? 'A row that has no id, uri or email can be told from a new one only while it is unchanged, or while no other row has the same words. ' : ''}To see everything, make the call again without requestState.`, arguments: [] }
}
/** The structure a resource serves as JSON text. */
const embedded = (value: unknown) => {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return
  try { return JSON.parse(value) as unknown } catch { return undefined }
}

/** Fields that say whom or what a record is about: `id`, `person_id`, `customerEmail`, `recipients`, `name`. */
const ABOUT = /^(?:(?:full_|display_)?name|who|to|from)$|(?:^|_)(?:id|uri|email|phone|mobile|person|people|customer|client|contact|member|subscriber|recipient|subject|user)(?:_name)?$/
const about = (key: string) => ABOUT.test(spaced(key).toLowerCase().replace(/s$/, ''))
const address = (value: string) => /@|^\+\d/.test(value)
const plain = (value: string | number) => {
  const text = String(value).trim().toLowerCase()
  return /^\+\d/.test(text) ? text.replace(/[\s()-]/g, '') : text
}
const dated = (text: string) => /^\d{4}-\d\d/.test(text)
/** Every value in an answer with the field that holds it. An item of a bare list stands for a record. */
function* values(value: unknown, key = 'id'): Generator<[string, string | number]> {
  const text = embedded(value)
  if (text !== undefined) yield* values(text)
  else if (Array.isArray(value)) for (const item of value) yield* values(item, structured(item) ? key : 'id')
  else if (object(value)) for (const [name, item] of Object.entries(value)) yield* values(item, name)
  else if (typeof value === 'string' || typeof value === 'number') yield [key, value]
}
const parts = (value: string) => {
  try { value = decodeURIComponent(value) } catch { /* Not an encoded address. */ }
  return value.split(/[\s/:?#=&,;<>()"']+/).map(part => part.replace(/[.!]+$/, '')).filter(Boolean)
}
/** Whom and what an answer names. A date names nobody. */
function namesIn(answer: unknown): Set<string> {
  const names = new Set<string>()
  for (const [key, value] of values(answer)) {
    const text = plain(value)
    if (!text || dated(text) || !about(key) && !address(text)) continue
    names.add(text)
    const words = parts(text)
    for (const word of words) if (address(word)) names.add(word)
    if (text.includes('://') && words.length) names.add(words.at(-1)!)
  }
  return names
}
/** Whether a record names any of them, in a field, an address or its words. A bare number does so only as a label. */
const mentions = (record: unknown, names: ReadonlySet<string>) => [...values(record)].some(([key, value]) => {
  const text = plain(value)
  return (typeof value === 'string' ? [text, ...parts(text)] : [text]).some(word => names.has(word) && (about(key) || text.includes('://') || !/^\d+$/.test(word)))
})

/** The approval named the records of the answer it was given for. An unfixed read is still made anew, so a record
 * that is gone stays gone and a field shows its present value. A row without an id, uri or email is the approved one while
 * it is unchanged, or while its words are those of one approved row and of no other row then or now: its figures may have
 * changed since. `known` is true inside a record that was there: its own words may have changed since, and a plain field
 * added to it is shown.
 * Anything else that is added to a record or beside the records can change what they mean, so it ends the approval. So does
 * a later record that names somebody or something the answer names. A later record of its own is left out and counted: it
 * needs its own approval. Changed prose outside a record cannot be told apart from a new record, so it ends the approval too. */
export function namedAnswer(tool: ToolDefinition, fresh: CallResult, original: CallResult): { result: CallResult; notice?: CallNotice } {
  const left: Left = { records: 0, rows: 0, links: 0 }, wire = (value: unknown) => value === undefined ? undefined : JSON.parse(JSON.stringify(value))
  const page = wire(fresh.result), before = wire(original.result)
  if (before === undefined) throw ended()
  let names: Set<string> | undefined
  const leaveOut = (record: unknown, inside: boolean, beside: unknown[], as: keyof Left) => {
    if (tool.laterRecords !== 'separate') {
      names ??= namesIn([before, original.resources ?? []])
      // Without a label nothing says whose a row is, so any word it shares with its neighbours counts.
      const known = as !== 'rows' ? names
        : new Set([...names, ...[...values(beside)].flatMap(([, value]) => typeof value === 'string' && !dated(value) ? [plain(value)] : [])])
      if (inside || mentions(record, known)) throw ended()
    }
    left[as]++
  }
  const hold = (now: unknown, then: unknown, known: boolean, declared: Fields = {}): unknown => {
    if (Array.isArray(now)) {
      const approved: unknown[] = Array.isArray(then) ? then : []
      const earlier = new Map(approved.map(item => [identity(item), item])), rowThen = singled(approved), rowNow = singled(now)
      return now.flatMap(item => {
        if (earlier.has(identity(item))) return [hold(item, earlier.get(identity(item)), known)]
        const words = wordsOf(item), row = rowNow(words) && rowThen(words)
        if (row) return [hold(item, row, true)]
        if (known && !structured(item) && !/[\s@]/.test(String(item))) return [item]
        leaveOut(item, known, approved, object(item) && label(item) === undefined ? 'rows' : 'records')
        return []
      })
    }
    if (object(now)) {
      if (!object(then)) throw ended()
      const named = (value: Fields) => value.id ?? value.email
      if (named(now) !== undefined || named(then) !== undefined) {
        if (identity(now) !== identity(then)) throw ended()
        known = true
      }
      return Object.fromEntries(Object.entries(now).map(([key, value]) => {
        if (!Object.hasOwn(then, key) && (structured(value) || !known && !Object.hasOwn(declared, key))) throw ended()
        return [key, hold(value, then[key], known)]
      }))
    }
    if (known || typeof now !== 'string' || now === then) return now
    const text = embedded(now), was = embedded(then)
    if (text !== undefined && was !== undefined) return JSON.stringify(hold(text, was, false))
    // A cursor, date or state is one word and names nobody.
    if (/[\s@]/.test(now)) throw ended()
    return now
  }
  const { outputSchema: schema } = tool
  const result = canonical(page) === canonical(before) ? page : hold(page, before, false, object(schema) && object(schema.properties) ? schema.properties : {})
  if (!validateSchema(schema, result)) throw ended()
  const links = original.resources ?? [], resources = fresh.resources?.filter(link => {
    const there = links.some(item => item.uri === link.uri)
    if (!there) leaveOut(link, false, links, 'links')
    return there
  })
  return { result: { ...original, ...fresh, result, resources }, notice: leftOut(left) }
}
