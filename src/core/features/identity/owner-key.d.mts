export function createOwnerKeyHandler(options: {
  db: D1Database
  config: { origin: string; local?: boolean; branding: Record<string, unknown> & { signInPath: string } }
  owner(request: Request): Promise<string | null>
  signIn?(request: Request, token: string): Promise<Response>
  clock?: () => number
}): (request: Request) => Promise<Response | null>
export const OWNER_KEY_PATH: '/auth/owner-key'
export const OWNER_KEY_SIGNIN_PATH: '/auth/owner-key/signin'
export function ownerSigninRequest(request: Request, token: string): Request
