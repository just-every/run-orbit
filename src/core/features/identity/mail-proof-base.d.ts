declare module '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs' {
  import type { AuthConfig, AuthOptions } from '@runeditrun/rer/modules/operator-auth';

  /** Capability-only use of the pinned helper, with no sender or OA store. */
  export function ownerMailProof(options: {
    config: AuthConfig;
    clock: () => number;
    deployment: NonNullable<AuthOptions['mailProofDeployment']>;
  }): {
    availability(request: Request): 'none' | 'unverifiable';
    send(request: Request, input: unknown): Promise<unknown>;
  } | undefined;
}
