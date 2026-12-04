import { createOwnerMailProofHandler } from '@runeditrun/rer/modules/operator-auth';
import type { PlatformBindings } from '../../platform/assets';
import type { OrbitIdentity } from './auth';
import { identityMailProvider } from './mail';

type ProofContext = { bindings: PlatformBindings; identity: OrbitIdentity };

// The recorder also needs the native owner check. Re-read the owner at dispatch
// so a stale deployment address cannot receive a proof.
export const ownerMailProofResponse = createOwnerMailProofHandler(({ bindings, identity }: ProofContext) => {
  const { config, accounts, mail } = identity;
  return {
    db: bindings.DB, config,
    mailSender: mail && {
      async send(message) {
        const owner = await accounts.owner();
        if (!owner || message.to.length !== 1 || owner.email !== message.to[0]) {
          return { status: 'rejected', provider: identityMailProvider(bindings), providerMessageId: null };
        }
        return mail.send(message);
      },
    },
    mailProofDeployment: {
      RER_DEPLOY_FINGERPRINT: bindings.RER_DEPLOY_FINGERPRINT, RER_DEPLOY_VERSION: bindings.RER_DEPLOY_VERSION,
      RER_VERSION: bindings.RER_VERSION, RER_DEMO: bindings.RER_DEMO,
      MAIL_PROVIDER: identityMailProvider(bindings), MAIL_RELAY_URL: bindings.MAIL_RELAY_URL,
    },
  };
});
