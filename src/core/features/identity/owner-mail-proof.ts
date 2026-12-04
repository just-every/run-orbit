import type { AuthConfig, MailSender } from '@runeditrun/rer/modules/operator-auth';
import { ownerMailProof } from '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs';
import type { PlatformBindings } from '../../platform/assets';
import type { createNativeAccounts } from './accounts';
import { identityMailProvider } from './mail';

/** Base owns the signature, replay reservation, fixed message and receipt.
 * Orbit also checks the deployment address against its live owner at dispatch,
 * including in recorder mode where Base only reserves the nonce. */
export function nativeOwnerMailProof(bindings: PlatformBindings, config: AuthConfig, clock: () => number,
  accounts: ReturnType<typeof createNativeAccounts>, sender?: MailSender) {
  return ownerMailProof({
    config, clock,
    store: { first: (sql, args = []) => bindings.DB.prepare(sql).bind(...args).first() },
    mailSender: sender && {
      async send(message) {
        const owner = await accounts.owner();
        if (!owner || message.to.length !== 1 || owner.email !== message.to[0]) {
          return { status: 'rejected', provider: identityMailProvider(bindings), providerMessageId: null };
        }
        return sender.send(message);
      },
    },
    deployment: {
      RER_DEPLOY_FINGERPRINT: bindings.RER_DEPLOY_FINGERPRINT, RER_DEPLOY_VERSION: bindings.RER_DEPLOY_VERSION,
      RER_VERSION: bindings.RER_VERSION, RER_DEMO: bindings.RER_DEMO,
      MAIL_PROVIDER: identityMailProvider(bindings), MAIL_RELAY_URL: bindings.MAIL_RELAY_URL,
    },
  });
}
