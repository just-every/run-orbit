import {opaqueToken} from '@runeditrun/rer/internal/modules/operator-auth/crypto.mjs';
import {mailProofSignature} from '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs';

export async function signedMailProof(secret: string, origin: string, fingerprint: string, versionId: string) {
  const nonce = opaqueToken(), expiresAt = Date.now() + 45_000;
  return {nonce, expiresAt, signature: await mailProofSignature(secret, {origin, fingerprint, versionId, nonce, expiresAt})};
}
