declare module '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs' {
  import type { AuthConfig, AuthOptions, MailSender } from '@runeditrun/rer/modules/operator-auth';

  export function ownerMailProof(options: {
    config: AuthConfig;
    store: { first(sql: string, args?: unknown[]): Promise<unknown> };
    mailSender?: MailSender;
    clock: () => number;
    deployment: NonNullable<AuthOptions['mailProofDeployment']>;
  }): {
    availability(request: Request): 'none' | 'unverifiable' | 'available';
    send(request: Request, input: unknown): Promise<unknown>;
  } | undefined;
}
