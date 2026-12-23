import { AuthError } from '@runeditrun/rer/modules/operator-auth';
import { createPortabilityHandler, PortabilityError } from '@runeditrun/rer/modules/portability';
import { invalidateTransfersStatements } from '@runeditrun/rer/modules/portability/journal';
import portabilityPolicy from '../../../scripts/installer/portability-policy.mjs';
import { createOrbitIdentity } from '../features/identity';
import { provenNow } from '../features/identity/person-proof';
import { archiveImportActive } from '../platform/archive-maintenance';
import type { PlatformBindings } from '../platform/assets';

export const OWNER_BACKUP_PATH = '/api/portability/';
const refuse = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * `rer export --target remote`: the owner's whole backup out of a deployed Orbit, in the file a local `rer import`
 * restores. It only exports. A local copy is exported where it runs, and a demo has nothing to keep.
 */
export async function ownerBackupResponse(request: Request, bindings: PlatformBindings): Promise<Response> {
  if (bindings.AUTH_LOCAL === 'true' || bindings.RER_DEMO === '1') return refuse('route_not_found', 404);
  try {
    const identity = createOrbitIdentity(bindings), session = await identity?.auth.getSession(request);
    if (!identity || session?.operator.role !== 'owner') return refuse('unauthorized', 401);
    const handle = await createPortabilityHandler({
      db: bindings.DB, policy: portabilityPolicy, appOrigin: identity.config.origin,
      async authorize(_request, { operation, jobId }) {
        if (operation !== 'export') throw new PortabilityError('forbidden', 403);
        // The whole company leaves at once, so the owner confirms the start. The parts then go to whoever started it.
        if (request.method === 'POST' && !jobId) {
          if (!await provenNow(identity, bindings, request)) throw new PortabilityError('step_up_required', 403);
          if (await archiveImportActive(bindings.DB)) throw new PortabilityError('import_applying', 409);
          // An export that never finished leaves its copy of the company in the database. The next one removes it.
          await bindings.DB.batch(await invalidateTransfersStatements(bindings.DB));
        }
        return session.operator.id;
      },
    });
    return await handle(request) ?? refuse('route_not_found', 404);
  } catch (error) {
    if (error instanceof AuthError) return refuse(error.code, error.status);
    console.error('Owner backup failed:', error);
    return refuse('operation_failed', 503);
  }
}
