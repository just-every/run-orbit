import type { Capability } from './capabilities.mjs'
import type { ClassFacts, ClassId } from './policy/catalogue.ts'
import type { Decision } from './policy/decide.ts'
import type { ApproverRef } from './policy/document.ts'
import type { PolicyDocument } from './policy/document.ts'

export type JsonSchema = boolean | { [key: string]: unknown }
export interface JsonSchemaObject { type: 'object'; properties?: Record<string, JsonSchema>; required?: string[]; [key: string]: unknown }
export interface Person { id: string; email: string; name: string; role: string; active: boolean }
export interface Agent { id: string; name: string; specialist?: string | null }
/** Where admission came from: a signed Business token, or the seed's own credential. Embedded invocations carry none. */
export type PrincipalSource = 'business' | 'local'
export interface Principal { person: Person; agent: Agent; source?: PrincipalSource; scopes: string[]; clientId?: string; consent?: string; nativeProof?: { kind: string; reference: string }; operationId?: string; idempotencyKey?: string | null; continuationItemId?: string }
export interface PeopleAdapter {
  sponsor(claims: { sub: string }): Promise<Person | null>
  person(id: string): Promise<Person | null>
  session(request: Request): Promise<Person | null>
  /** Whether this session shows that its person is there; when it does not, it reads and never decides. See ADOPTING.md. */
  provesPerson?(request: Request): Promise<boolean>
  businessRole?(person: Person): 'owner' | 'editor' | null
  /** Whether anybody holds this role here or is invited to it. Without it a request for any editor waits out its time, also where none is left. */
  holds?(role: 'editor'): Promise<boolean>
  businessMember?(person: Person): Promise<{ id: string; role: 'owner' | 'editor' | null } | null>
  /** Reads the durable Business stop state; see README.md, Wire and authority, for the stop contract.
   * The subject mapping in sponsor() must survive a stop so signed policy remains adoptable. */
  businessStopped(): Promise<boolean>
  /** Trusted SQL predicate against this door's D1, required for approvalBatch. */
  businessRunningSql?: string
  /** Bind this Business's current owner and the version of their access in the same write as a Today answer. */
  ownerGuard?(owner: string, person: Person, access: string): import('./audit.ts').SqlGuard
}
export interface Trust { issuer: string; installationId: string; appOrigin: string; publicKeys: Record<string, JsonWebKey> }
export interface ClassAndFacts { class: ClassId; facts: ClassFacts }
export interface PreparedBy { agent: { id: string; name: string }; for: { id: string; name: string }; label: string }
export type EventActor = ({ kind: 'agent' } & PreparedBy) | { kind: 'person'; person: { id: string; name: string } } | { kind: 'business' }
export interface AgentEvent { id: string; type: string; uri: string; actor: EventActor; at: string; [key: string]: unknown }
export interface ToolContext {
  readonly db: D1Database
  readonly person: Readonly<Person>; readonly agent: Readonly<Agent>
  readonly consent?: string; readonly scopes: readonly string[]; readonly clientId?: string
  readonly operationId: string; readonly idempotencyKey: string | null
  /** During run of a fixed approved read, including collection, the execution that owns usage. */
  readonly approvedReadId?: string
  readonly continuationItemId?: string
  readonly nativeProof?: Readonly<{ kind: string; reference: string }>
  readonly actor: { readonly agent: Readonly<PreparedBy['agent']>; readonly for: Readonly<PreparedBy['for']>; readonly label: string }
  readonly seed: string; readonly origin: string; readonly door: 'mcp' | 'embedded'
  /** During a saved Business mutation only. First write must affect exactly one row. */
  readonly approvalBatch?: (effect: D1PreparedStatement, dependents?: D1PreparedStatement[]) => Promise<D1Result[]>
  readonly approvers: readonly Readonly<{ id: string; name: string }>[]
  /** While a call runs on the owner's lasting yes: a condition for the tool's own write, false once the yes is taken back. */
  readonly standing?: Readonly<StandingGuard>
  readonly now: () => number
  readonly emit: (type: string, uri: string, data?: Record<string, unknown>) => void
}
export interface StandingGuard { sql: string; values: ReadonlyArray<string>; /** The lasting yes this call runs on. */ standing: string }
export interface NativeTarget { kind: string; id: string }
/** What the tool does by itself at a later time: when, in ISO form, and the address of the page where a person can stop it before then. */
export interface Planned { at: string; stop?: string }
/** SHA-256 of the entire visible report snapshot, including detail outside this page. */
export interface FixedRead { revision: string | number; snapshot: string }
export interface InvocationIdentity {
  person: Pick<Person, 'id'>; agent: Agent; scopes: readonly string[]; clientId?: string; consent?: string
  /** Resume a native queue item using its door-issued admission identity. */
  operationId?: string
}

export interface ApprovalSummary {
  /** The words this action sends or publishes, exactly as their reader will see them. The pages show them first, with their line breaks. */
  text?: string
  target?: { id?: string; name?: string; email?: string }; recipients?: string[]
  amount?: { value: number; currency: string }; payee?: string; role?: string; items?: string[]
}
export type ApprovalDisplaySummary = (ApprovalSummary | { arguments: Record<string, unknown> } | { uri: string }) & { nativeTarget?: NativeTarget; company_policy?: CompanyPolicyDecision
  /** Once the call can no longer run: the parts of the summary the record dropped as private. */
  withheld?: string[] }
export interface UndoContext {
  db: D1Database; person: Person; agent: null; actor: { kind: 'person'; person: { id: string; name: string }; label: string }
  seed: string; origin: string; now(): number; door: 'mcp' | 'embedded'
  emit(type: string, uri: string, data?: Record<string, unknown>): void
}
export type OwnerPreview = Omit<import('./native-press-wire.ts').PressContent, 'allows' | 'returned'> & {
  /** Bind additional native state, never returned to the Business. No presentation-only identifiers. */
  source?: string
  /** Trusted native predicate for the state behind these words. Compare in the answer and the first native write. */
  guard?: import('./audit.ts').SqlGuard
}

/** What a tool can say of an earlier call of its own: see `reconcile`. */
export type Recorded = Omit<Awaited<ReturnType<ToolDefinition['run']>>, 'undo' | 'fixedRead'> | 'nothing' | null

export interface ToolDefinition {
  name: string; title: string; description: string; scope: string; readOnly: boolean
  /** Only invoke may call this tool; omitted keeps MCP discovery and calls. */
  exposure?: 'invoke'
  inputSchema: JsonSchemaObject; outputSchema: JsonSchema; classes: ClassId[]; clauses: string[]
  /** Always enforce current native authority. On completed replay, use the
   * recorded effect facts instead of requiring consumed preparation state. */
  classify(args: Record<string, unknown>, ctx: ToolContext, completed?: readonly ClassAndFacts[]): ClassAndFacts[] | Promise<ClassAndFacts[]>
  /** Resolve current native evidence. Only unrelated arguments return null. Repeat
   * the evidence from the actual projection in run, alongside the result. */
  fixedRead?(args: Record<string, unknown>, ctx: ToolContext): Promise<FixedRead | null>
  /** For a read whose later records never change what an earlier one means, such as orders. Without it, a record that was added
   * after an approval and names somebody or something in the approved answer ends that approval. Never on a tool that shows
   * consents, stops or messages. */
  laterRecords?: 'separate'
  /** Only for a read that, at the yes, returns nothing but that it was given, so that no private data stays in the saved request.
   * The repeated call then reads anew and is held to what the person was shown and its facts, not to records named at the yes. The
   * tool itself must still check the approval, and keep out what the yes did not cover. Leave it off any read that answers at the yes. */
  acknowledges?: true
  /** `did` is one sentence on what an approved call did, as far as the tool itself knows. The person who said yes and the agent read it.
   * `planned` says that the act itself comes later. Return it whenever the tool holds the act until a time. */
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<{ result: unknown; did?: string; planned?: Planned; resources?: Array<{ uri: string; name: string }>; undo?: unknown; fixedRead?: FixedRead }>
  /** What this app's own record says of an approved call whose run ended without an answer: what `run` would have returned; `'nothing'`, where
   * the record shows that nothing was done; or null while neither is certain. The door calls it a minute or more after the yes, any number
   * of times, and never runs the call again. It only reads, and finds the call by `ctx.operationId`: the arguments can be gone by then.
   * An outside service that was or may have been called, and a receipt that is missing, are null. See ADOPTING.md. */
  reconcile?(ctx: ToolContext): Promise<Recorded>
  /** For a read whose answer holds the company's own figures and settings and no records about people. Its approval covers the
   * answer as it stands at each call: leaving out changed rows, as for named records, would leave totals that do not add up. */
  presentAnswer?: boolean
  revisionType?: 'integer' | 'number' | 'string'
  revision?(args: Record<string, unknown>, ctx: ToolContext): Promise<string | number | null>
  /** The records this call rests on, each under a plain name a person understands, such as "invoice 1042", and without personal
   * details. The value is the record or its own revision, and null where there is none. A waiting request then stays good while
   * other work goes on, and ends when one of these changes. Name everything `run` relies on, also what `summary` does not show. */
  reads?(args: Record<string, unknown>, ctx: ToolContext): Promise<Record<string, unknown>>
  summary?(args: Record<string, unknown>, ctx: ToolContext): ApprovalSummary | Promise<ApprovalSummary>
  /** When this call stops being of any use, as an ISO time with its zone, or null. A request for a person ends then, where policy
   * would let it wait longer. Read once, as the request opens. */
  ends?(args: Record<string, unknown>, ctx: ToolContext): string | null | Promise<string | null>
  /** One sentence for the person who decides on what has become true about a waiting request, such as a first day that has passed, or
   * null. Read each time the request is shown. The yes is not bound to it, so a change never ends the request. */
  notice?(args: Record<string, unknown>, ctx: ToolContext): string | null | Promise<string | null>
  /** Full, current, private account of this exact action. Null keeps it on its own approval page.
   * Read only. Cover every effect, address, attachment, notice and time. Bind mutable sources with reads/revision. */
  ownerPreview?(args: Record<string, unknown>, ctx: ToolContext, summary: ApprovalDisplaySummary): OwnerPreview | null | Promise<OwnerPreview | null>
  /** The agent that asks may read all of `summary`, also what it did not send itself. Its scope for this tool has to allow every fact in it.
   * Without this a held answer repeats only the agent's own words and says that the owner reads more. */
  summaryForAgent?: true
  target?(args: Record<string, unknown>, ctx: ToolContext): NativeTarget | null | Promise<NativeTarget | null>
  /** Resolve persisted native queue identity, bound to its originating admission. */
  continuationItem?(args: Record<string, unknown>, ctx: ToolContext): { id: string; operationId: string } | null | Promise<{ id: string; operationId: string } | null>
  undo?(saved: unknown, ctx: UndoContext): Promise<void>
  authority?: 'none' | ((args: Record<string, unknown>, ctx: ToolContext) => Promise<{ subject: string; widens: boolean } | null>)
  effect?: { kind: 'record'; justification: string }
  proof?: 'native'; proofKind?: string
  widens?: false; narrowing?: { effect: 'revoke' | 'narrow'; target: string | string[] }
  /** Its answers, refusals included, can hold words from outside the company: a customer's note, a sender's name, a file. */
  untrusted?: boolean
  /** This call brings in records from files or another service. In a paired app it is refused while the owner has imports
   * off, agents are paused or the Business link ended. A function answers for a call that only sometimes does. Leave it off
   * a call that undoes an import or reads its progress. */
  imports?: true | ((args: Record<string, unknown>) => boolean)
  /** The new ways this tool writes to a company's customers. Without it the tool behaves as it always did. */
  standing?: StandingKinds
}
/** The first call of each kind waits for the owner's yes, also where company policy lets the call run. */
export interface StandingKinds {
  /** One entry per kind, named `<seed>.<...>`, with the sentence the owner reads on what a lasting yes allows. */
  words: Readonly<Record<string, string>>
  /** The kind this call is, or null when it is no first approach of its own: the call sends nothing to a customer, or it
   * carries out something the owner already approved. Read it from the tool's own records, never from what the agent says. */
  kind(args: Record<string, unknown>, ctx: ToolContext, classes: readonly ClassAndFacts[]): string | null | Promise<string | null>
  /** A yes to these kinds never stands: each send asks. */
  once?: true
}
export type ResourceContext = Principal & { db: D1Database }
export interface ResourceDefinition {
  uriTemplate: string; name: string; description?: string; mimeType?: string; scope?: string; classes: ClassId[]
  /** Additional scope for a local credential to list this resource template. */
  localDiscoveryScope?: string
  classify(record: { json?: unknown; text?: string }, ctx: ResourceContext): ClassAndFacts[] | Promise<ClassAndFacts[]>
  read(uri: string, ctx: ResourceContext): Promise<{ json?: unknown; text?: string; untrusted?: boolean } | null>
}
export type CompanyPolicyDecision =
  | { decision: 'allow'; rule: string; revision: string }
  | { decision: 'deny'; rule: string; revision: string }
  | { decision: 'hold'; rule: string; revision: string; approvers: ApproverRef[]; wait: string }
type Immutable<T> = T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T
export type CompanyPolicyInput = Immutable<{
  tool: string; args: Record<string, unknown>; classes: ClassAndFacts[]; target: NativeTarget | null; policy: Decision
}>
export type CompanyPolicyContext = Pick<ToolContext, 'db' | 'person' | 'agent' | 'consent' | 'scopes' | 'clientId' | 'operationId' | 'idempotencyKey' | 'seed' | 'origin' | 'now' | 'door'>
/** A job the tool lets its installing agent grant itself; scopes must be ones the door serves. */
export interface InstallerJob { id: string; title: string; scopes: string[]; specialist?: string | null }
export interface InstallerGrantOptions {
  /** Public P-256 JWKs by kid, set only by whoever deploys the installation; null or empty keeps the door dark. */
  keys: Record<string, JsonWebKey> | null
  /** The native person every installer grant acts for, normally the installation's current owner. */
  sponsor(): Promise<Person | null>
  jobs: InstallerJob[]
}
/** Work that waits for a person outside the door's own queues. */
export interface WaitingWork { title: string; detail: string; path: string }
export interface AgentDoorOptions {
  erasure?: import("./erasure.ts").AgentErasureOptions
  /** The app's archive checkpoint, written together with the end of an agent's access or of a lasting yes: no archive made before it is
   * restored here by itself, so neither comes back with one. With modules/portability: `checkpointStatements()`. */
  checkpoint?(): Promise<D1PreparedStatement[]>
  seed: string; name: string; specialist: string; version?: string; db: D1Database; origin: string; trust: Trust | null
  /** The seed's own words for `initialize`: what the tool is for, the routine work an agent does through this door, where that
   * work waits for people, and the guide's address. Without them the door names only its specialist. */
  instructions?: string
  capabilities?: readonly Capability[]
  tools: ToolDefinition[]; resources?: ResourceDefinition[]
  prompts?: Array<{ name: string; title?: string; description: string; clauses?: string[]; messages(args: Record<string, string>): unknown[] }>
  notTools?: Array<{ clauses: string[]; reason: 'device' | 'screen' | 'connector' | 'import-door' | 'installation' }>
  people: PeopleAdapter
  installer?: InstallerGrantOptions
  /** Pass it where agents can bring records in: Agents then shows the owner the switch. `setting` is RER_IMPORT_DOOR as
   * deployed: `off` closes imports whatever the owner chose. */
  imports?: { setting?: string }
  localCredentials?(request: Request): Promise<{ sponsor: { id: string }; agent: Agent; scopes: string[]; clientId?: string } | null>
  nativeProof?: {
    handoff(input: { kind: string; tool: string; principal: Principal }): string | Promise<string>
    verify(input: { kind: string; tool: string; args: Record<string, unknown>; principal: Principal; reference: string }): Promise<boolean>
  }
  /** Read-only native rule evaluation; may only restrict the class policy. */
  companyPolicy?: {
    decide(input: CompanyPolicyInput, ctx: CompanyPolicyContext): CompanyPolicyDecision | Promise<CompanyPolicyDecision>
    /** Kinds of action where `decide` still asks while no rule of the owner's names them, each as the owner reads that answer:
     * "Allow, but ask first for prices". The policy form then offers it beside "Allow all without asking". */
    unnamed?: Partial<Record<ClassId, string>>
  }
  currentScopes?(principal: Principal): Promise<string[]>
  /** Whether the Business enters this tool or only asks (modules/business-access). Leave it out in an app without that gate. */
  businessAccess?: 'enter' | 'ask' | 'ask-with-words'
  /** What else of this app ends or changes when its owner lets the Business only ask: the sentence its page gives as `alsoEnds`. Anybody can
   * read it, and `rer deploy --business` prints it when it has made that choice. */
  businessAccessEnds?: string
  /** The address of the page in this app that shows a record (`ToolDefinition.target`), or null where there is none or this person may not
   * open it. An owner or editor who may not read a request finds what it is about there. Without it their link opens the app. */
  recordPage?(target: NativeTarget, person: Person): string | null | Promise<string | null>
  /** A section of the app's own on Agents, for its owner. */
  ownerSection?(): string | Promise<string>
  /** For an app that runs AI by itself: one plain sentence on what Pause and Stop mean for it, or null where none is set up. It stands
   * under the state on Agents. After a Stop, the owner reads a button beside it that lets the AI go on (own-ai.ts). */
  ownAi?(held: import('./own-ai.ts').OwnAiHeld | null): string | null | Promise<string | null>
  paths?: string[]; limits?: { requestsPerMinute?: number; maxBodyBytes?: number }
  /** Work outside the door's own queues that waits for this person, such as saved drafts, for /agents to list. */
  waiting?(person: Person): Promise<WaitingWork[]>
  onEvent?(event: AgentEvent): void | Promise<void>; now?(): number
  /** The seed's own refusal codes -> {message, next}; an entry replaces the door's entry for the same code. */
  answers?: Record<string, import('./answers.ts').AnswerEntry>
}
export interface DecisionMeta { company_policy?: CompanyPolicyDecision; id: string; disposition: string; revision: number | null; classes: Array<{ class: string; facts: object; rule: string | null; do: string }> }
/** One place where a value differs from its schema. `expected` completes "<field> must be ...". */
export interface SchemaProblem { field: string; reason: 'missing' | 'invalid'; expected: string }
/** Undeclared argument names a call was answered without. `more` counts names too long or unusual to repeat. */
export interface CallNotice { message: string; arguments: string[]; more?: number }
export interface CallResult {
  notice?: CallNotice
  outcome: 'done' | 'pending' | 'refused'; code?: string; result?: unknown; decision: DecisionMeta | null
  /** A refusal's words: what happened and what the agent can do next (`ToolRefusal` message, else the answers table). */
  message?: string; next?: string
  /** While it waits for a person: what that person reads about the request, as far as this agent may read it. */
  owner_reads?: import('./business-today.ts').OwnerReads
  fields?: Record<string, unknown>; resources?: Array<{ uri: string; name: string }>; review?: { id: string }
  approval?: { id: string; url: string; expires_at: string
    /** A yes was given and carried nothing out, for a reason that ends by itself. The request waits for the person again. */
    returned?: Omit<import('./standing.ts').Returned, 'name' | 'untrusted'> }
  /** While it waits for the owner of the Business that asked: the Business tool that puts it on their Today, and its arguments. */
  business_request?: { tool: string; arguments: import('./business-today.ts').CarriedRequest }
  /** The tool's own sentence on what an approved call did. */
  did?: string
  /** What an approved call left for the tool to do later. */
  planned?: Planned
  receipt?: Record<string, unknown>; requestState?: string; untrusted?: boolean; execution_id?: string
}
export interface AgentDoor {
  handle(request: Request): Promise<Response | null>
  invoke(name: string, args: Record<string, unknown>, who: InvocationIdentity, proofReference?: string): Promise<CallResult>
  emit(event: { type: string; uri: string; person: Person; data?: Record<string, unknown> }): Promise<void>
  /** Whether /agents/approvals/<approval> waits now for an answer of the person with this id. Decides nothing. */
  approvalWaits(ask: { approval: string; person: string }): Promise<boolean>
}
export interface PolicyState {
  business: string | null; seq: number | null; revision: number | null; paused: boolean; localPaused: boolean
  revoked: { agents: string[]; consents: string[] }; document: PolicyDocument | null; expires: number | null; iat: number | null
}
export interface Runtime {
  options: AgentDoorOptions; tools: ToolDefinition[]; now(): number
}
