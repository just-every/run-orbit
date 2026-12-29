import { CATALOGUE, classIds } from './policy/catalogue.ts'
import { SCHEMA, scopeFields, type DocumentInvalid, type Problem } from './policy/document.ts'
import { className } from './page-words.ts'

const who = '"sponsor" (the person the agent works for), "role:owner", "role:editor" or "person:" and an id'
const classes = `${classIds.join(', ')}, or "*" for all the rest`
/** What each field of a rule takes. */
const ruleFields: Record<string, string> = {
  id: '"id" must be 1 to 32 small letters, digits or hyphens, and no two rules may share one',
  class: `"class" must be one of ${classes}`,
  do: '"do" must be "autonomous" (allow), "review" (allow, then review), "approval" (ask first) or "blocked"',
  approver: `"approver" must be a list of at least one of ${who}, such as ["role:owner"]`,
  wait: '"wait" must be from one hour to 30 days, written like "PT4H" for four hours or "P7D" for seven days',
  seed: '"seed" must be the short name of an app', specialist: '"specialist" must be the name of a specialist', agent: '"agent" must be the id of an agent',
  counterparty: '"counterparty" must be "internal", "known", "new" or "public", in a rule for external, money, commitment or "*"',
  direction: '"direction" must be "widens" or "narrows", in a rule for access or "*"',
  max: '"max" must be a whole number, or for money and commitment an amount like {"amount": 5000, "currency": "EUR"}',
  max_per_day: '"max_per_day" must be a whole number, or for money and commitment an amount like {"amount": 5000, "currency": "EUR"}',
}
const topFields: Record<string, string> = {
  schema: `"schema" must be "${SCHEMA}"`, catalogue: `"catalogue" must be "${CATALOGUE}"`, rules: '"rules" must be a list of at most 200 rules',
  reviewers: `"reviewers" must be a list of ${who}`, spend: '"spend" must be {"none": true}',
}
const shown = (value: unknown) => {
  const text = JSON.stringify(value)
  return text === undefined ? '' : ` It says ${text.length > 80 ? text.slice(0, 79) + '…' : text}.`
}
const part = (value: unknown, key: string) => value !== null && typeof value === 'object' && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined

/** What is wrong in a policy document that a person wrote, by the rule and field they can find in it. */
export function documentMistake({ path, reason }: Pick<DocumentInvalid, 'path' | 'reason'>, document: unknown): string {
  const [, index, field] = /^\$\.rules\[(\d+)\](?:\.([^.[]+))?/.exec(path) ?? [], twice = (name: string) => `"${name}" is there twice. Keep one.`
  if (index !== undefined) {
    const rule = part(part(document, 'rules'), index), id = part(rule, 'id'), named = `Rule ${Number(index) + 1}${typeof id === 'string' && field !== 'id' ? ` ("${id.slice(0, 40)}")` : ''}: `
    if (!field) return `${named}a rule is written in { } with "id", "class" and "do".${shown(rule)}`
    if (reason === 'twice') return named + twice(field)
    if (!Object.hasOwn(ruleFields, field)) return `${named}"${field}" is no field of a rule. A rule takes id, class, do, approver, wait, ${scopeFields.join(', ')}.`
    if ((field === 'approver' || field === 'wait') && part(rule, 'do') !== 'approval') return `${named}"${field}" belongs only in a rule that asks first. Take it out, or set "do" to "approval".`
    const value = part(rule, field)
    return `${named}${ruleFields[field]}.${value === undefined ? ' It is missing.' : shown(value)}`
  }
  const top = /^\$\.([^.[]+)/.exec(path)?.[1]
  if (!top) return 'The policy must be one document in { }, of at most 32,768 bytes.'
  if (reason === 'twice') return twice(top)
  return Object.hasOwn(topFields, top) ? `${topFields[top]}.${part(document, top) === undefined ? ' It is missing.' : shown(part(document, top))}` : `"${top}" is no part of a policy. It has schema, catalogue, rules, reviewers and spend.`
}

/** What a document that is written correctly still leaves open. */
export function openQuestions(problems: readonly Problem[]): string {
  const missing = problems.flatMap(problem => problem.class ? [`${className(problem.class)} (${problem.class})`] : [])
  return [missing.length ? `There is no answer yet for ${missing.join(', ')}. Add a rule for ${missing.length === 1 ? 'it' : 'each'} without a limit, or one with the class "*" for all the rest.` : '',
    ...problems.flatMap(({ kind, rule }) => kind === 'approver' || kind === 'wait' ? [`The rule "${rule}": ${ruleFields[kind]}.`] : []),
    problems.some(problem => problem.kind === 'reviewers') ? 'A rule lets something run and has it reviewed, so "reviewers" must name who reviews, such as ["role:owner"].' : '',
    problems.some(problem => problem.kind === 'spend') ? 'Say what agents may spend on paid AI: "spend": {"none": true}.' : ''].filter(Boolean).join(' ')
}
