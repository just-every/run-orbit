import type {Trust} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';

export function installationTrust(bindings: PlatformBindings): Trust | null {
  const issuer = bindings.RER_OWNER_CLAIM_ISSUER, installationId = bindings.RER_OWNER_CLAIM_INSTALLATION_ID;
  const appOrigin = bindings.RER_OWNER_CLAIM_APP_ORIGIN ?? bindings.AUTH_ORIGIN, publicKeys = bindings.RER_OWNER_CLAIM_PUBLIC_KEYS;
  if (![issuer, installationId, bindings.RER_OWNER_CLAIM_APP_ORIGIN, publicKeys].some(Boolean)) return null;
  if (!issuer || !installationId || !appOrigin || !publicKeys || appOrigin !== bindings.AUTH_ORIGIN) throw new Error('Incomplete agent door trust configuration');
  return {issuer,installationId,appOrigin,publicKeys:JSON.parse(publicKeys) as Trust['publicKeys']};
}
