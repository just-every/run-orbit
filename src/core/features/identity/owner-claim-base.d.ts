// Types for Base's shared transport helpers; runtime remains in the pinned package.
declare module '@runeditrun/rer/internal/modules/owner-claim/verify.mjs' {
  import type {OwnerClaimConfig} from '@runeditrun/rer/modules/owner-claim';
  export function configureClaim(input: unknown): Readonly<OwnerClaimConfig>;
}
declare module '@runeditrun/rer/internal/modules/owner-claim/page.mjs' {
  import type {OwnerClaimConfig} from '@runeditrun/rer/modules/owner-claim';
  export function confirmationPage(config: OwnerClaimConfig, head?: boolean): Response;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/http.mjs' {
  import type {AuthConfig} from '@runeditrun/rer/modules/operator-auth';
  export function requireOrigin(request: Request, config: AuthConfig): void;
  export function requirePost(request: Request, config: AuthConfig): void;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/crypto.mjs' {
  export function hashToken(secret: string, purpose: string, token: string): Promise<string>;
  export function markedFor(hash: (purpose: string, value: string) => Promise<string>, purpose: string, token: unknown): Promise<boolean>;
  export function constantEqual(a: string, b: string): boolean;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/page.mjs' {
  export function pageResponse(input: { branding: unknown; heading: string; content: string; status?: number; method?: string; title?: string; referrer?: string }): Promise<Response>;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/accounts/open-cookie.mjs' {
  type Keyed = (purpose: string, value: string) => Promise<string>;
  export const MAX_STATEMENT: number;
  export const clearedOpenCookie: string;
  export function openCookie(input: { config: { sessionMaxSeconds: number }; hash: Keyed }, session: { hash: string }, openId: string, signed: string): Promise<string>;
  export function openFrom(input: { hash: Keyed }, request: Request, session: { hash: string }): Promise<{ openId: string; signed: string } | null>;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/accounts/business-open.mjs' {
  export function businessOpen(input: {
    config: { origin: string; local: boolean; secure: boolean }; clock: () => number;
    store: { first(sql: string, args?: unknown[]): Promise<unknown> };
    sessions: { hash(purpose: string, value: string): Promise<string> };
    businessOpenProof?: { available(): Promise<boolean>; verify(token: unknown, input: { openId: string; at: number }): Promise<{ iss: string; aud: string } | null> };
  }): { begin(request: Request): Promise<Response> };
}
declare module '@runeditrun/rer/internal/modules/operator-auth/input.mjs' {
  export function readInput(request: Request): Promise<Record<string, unknown>>;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/owner-signin-grant.mjs' {
  export const OWNER_SIGNIN_SECONDS: number;
  export function ownerSigninDigest(token: string): Promise<string>;
}
declare module '@runeditrun/rer/internal/modules/operator-auth/identity/email-link/confirmation.mjs' {
  import type {OperatorAuth} from '@runeditrun/rer/modules/operator-auth';
  export function confirmationResponse(input:{branding:OperatorAuth['presentation'];preview:{kind:'owner';expiresInMinutes:number}|null;token:string|null;method:string;action:string}): Promise<Response>;
}
