import { classIds, type ClassId } from './policy/catalogue.ts'
import { canonical, durationSeconds, scopeFields, type Disposition, type PolicyDocument, type Rule } from './policy/document.ts'

/** What the owner's form writes besides the answers. */
export const formPolicy = {
  asksFirst: { approver: ['role:owner'], wait: 'P30D' } satisfies Pick<Rule, 'approver' | 'wait'>,
  rest: { reviewers: ['role:owner'], spend: { none: true } } satisfies Pick<PolicyDocument, 'reviewers' | 'spend'>,
}

/** The rule for whatever no other rule names, in force until the owner saves a policy. It names no kind of action, so what
 * the app still asks about stays: the door holds the first of each kind of customer send (standing.ts), and an app's own
 * rule can hold more (company-policy.ts). A rule that names the kind and lets it go is the owner's yes and ends that. */
export const unnamedAllowed: Rule = { id: 'approved-tools', class: '*', do: 'autonomous' }

/** An answer in the form. `unnamed` is allowed, and named by no rule. */
export type FormAnswer = Disposition | 'unnamed'

/** The answer in force for one kind of action, or undefined where the policy has none. */
export function formAnswer({ rules }: PolicyDocument, cls: ClassId): FormAnswer | undefined {
  const rule = rules.find(rule => rule.class === cls) ?? rules.find(rule => rule.class === '*')
  return rule?.class === '*' && rule.do === 'autonomous' ? 'unnamed' : rule?.do
}

/** The rules for whatever stays unnamed. The last one would also allow a kind of action this app gains later, which the
 * owner was never asked about, so each kind the app does not have yet asks first. */
const unnamedRules = (classes: readonly ClassId[]): Rule[] =>
  [...classIds.filter(cls => !classes.includes(cls)).map((cls): Rule => ({ id: cls, class: cls, do: 'approval', ...formPolicy.asksFirst })), unnamedAllowed]

/** What the owner's first save starts from: the policy in force until then. The page script changes only the answers the
 * owner changed, so an answer nobody touched never becomes a rule that names it. */
export function firstPolicy(document: PolicyDocument, classes: readonly ClassId[]): PolicyDocument {
  const named = document.rules.filter(rule => rule.class !== '*')
  return { ...document, ...formPolicy.rest, rules: [...named, ...unnamedRules(classes).filter(rule => !named.some(({ class: cls }) => cls === rule.class))] }
}

/** What the form adds when a kind goes back to unnamed: a rule for the rest that allows, and by name what the rest had said
 * until now. The page script leaves out that kind and every kind the document names itself. */
export function restRules({ rules }: PolicyDocument, classes: readonly ClassId[]): Rule[] {
  const rest = rules.find(rule => rule.class === '*')
  return !rest ? unnamedRules(classes) : rest.do === 'autonomous' ? [rest] : [...classIds.map(cls => ({ ...rest, id: cls, class: cls })), unnamedAllowed]
}

const refWords: Record<string, string> = { sponsor: 'the person the agent works for', 'role:owner': 'an owner', 'role:editor': 'an editor' }
/** Who says yes and until when, where an owner's own rule differs there from what the form writes. */
export function askTerms(rule: Rule | undefined): string {
  if (rule?.do !== 'approval' || canonical({ approver: rule.approver, wait: rule.wait }) === canonical(formPolicy.asksFirst)) return ''
  const hours = Math.floor(durationSeconds(rule.wait)! / 3600), one = hours % 24 ? [hours, 'hour'] : [hours / 24, 'day']
  return `${[...new Set(rule.approver!.map(ref => refWords[ref] ?? 'a named person'))].join(' or ').replace(/^./, first => first.toUpperCase())} says yes within ${one[0]} ${one[1]}${one[0] === 1 ? '' : 's'}. Another answer here drops that.`
}

/** Whether the form can show this policy: one plain rule for a kind of action, and at most one for the rest. A limit, a rule for one
 * agent or customer, or two rules for one kind say more than one answer can. */
export function formShows({ rules, spend }: PolicyDocument): boolean {
  return !(spend && 'caps' in spend) && new Set(rules.map(rule => rule.class)).size === rules.length && rules.every(rule => scopeFields.every(field => rule[field] === undefined))
}
