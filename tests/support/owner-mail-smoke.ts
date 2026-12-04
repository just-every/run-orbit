import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {unstable_DevEnv} from 'wrangler';
import {smokeMail} from '@runeditrun/rer/internal/cli/smoke-mail.mjs';
import {MAIL_PROOF_PATH, MAIL_PROOF_PROTOCOL} from '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs';
import {bootstrapStatement} from '../../src/core/features/identity/bootstrap';
import {createId} from '../../src/core/shared/ids';
import {availablePort} from './available-port';
import type {isolatedDatabase} from './isolated-database';
import {localFetch, ownerProofRecorder} from './owner-proof-recorder';
import {signedMailProof} from './signed-mail-proof';
import {sessionCookieName, testAuth} from './test-auth';

/** Run the pinned signed client against the production bundle and its real native D1. */
export async function emittedOwnerMailSmoke(fixture: Awaited<ReturnType<typeof isolatedDatabase>>) {
  const port = await availablePort(), origin = `https://127.0.0.1:${port}`;
  const owner = 'current-owner@orbit.example.test', ownerId = createId();
  await bootstrapStatement(fixture.db, {ownerId, email: owner, displayName: 'Fixture Owner', now: Date.now()}).run();
  const session = await testAuth(fixture.db).createSession(ownerId);
  const cookie = sessionCookieName + '=' + session.token;
  await fixture.close();

  const sessionSecret = crypto.randomUUID(), fingerprint = crypto.randomUUID(), versionId = crypto.randomUUID();
  const {version} = JSON.parse(await readFile('package.json', 'utf8'));
  const receipt = {worker: 'orbit-local-proof', fingerprint, source: {version}, provider: {versionId}};
  const envFile = join(fixture.directory, '.dev.vars.deploy');
  await writeFile(envFile, 'SESSION_SECRET=' + sessionSecret + '\n', {mode: 0o600});
  const declaration = JSON.parse(await readFile('deploy.json', 'utf8'));
  const recorder = await ownerProofRecorder(fixture.directory);
  const send = localFetch(recorder.certificate.cert, origin);
  const headers = {origin, 'content-type': 'application/json', 'rer-mail-proof': MAIL_PROOF_PROTOCOL};
  const post = (input: unknown, extra = {}) => send(origin + MAIL_PROOF_PATH, {
    method: 'POST', headers: {...headers, ...extra}, body: JSON.stringify(input),
  });
  try {
    for (const provider of ['rer', 'none']) {
      const runtime = new unstable_DevEnv();
      try {
        const values = {AUTH_ORIGIN: origin, AUTH_LOCAL: 'false', OWNER_EMAIL: owner, SESSION_SECRET: sessionSecret,
          RER_DEPLOY_FINGERPRINT: fingerprint, RER_DEPLOY_VERSION: version, MAIL_PROVIDER: provider,
          MAIL_RELAY_URL: recorder.url, MAIL_API_KEY: recorder.credential, MAIL_FROM: 'orbit@recorder.test'};
        const bindings = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {type: 'secret_text' as const, value}]));
        const worker = await runtime.startWorker({config: resolve('dist/server/wrangler.json'),
          bindings: {...bindings, RER_VERSION: {type: 'json', value: {id: versionId}}},
          dev: {remote: false, persist: fixture.directory, watch: false, inspector: false, origin: {secure: true},
            server: {hostname:'127.0.0.1', port, secure:true, httpsKeyPath:recorder.certificate.keyPath, httpsCertPath:recorder.certificate.certPath},
            outboundService: recorder.forward}});
        await worker.ready;
        const head = await send(origin + MAIL_PROOF_PATH, {method:'HEAD', headers});
        assert.equal(head.status, 200);
        assert.equal(head.headers.get('rer-mail-proof-availability'), provider === 'none' ? 'none' : 'available');
        const smoke = (fetch: typeof send) => smokeMail({project: {root: fixture.directory, adapter: {}},
          options: {envFile}, declaration, environment:'production', origin, receipt, fetch});
        if (provider === 'none') {
          assert.equal((await smoke(send)).ran, false);
          const off = await post(await signedMailProof(sessionSecret, origin, fingerprint, versionId));
          assert.equal(off.status, 200);
          assert.equal((await off.json()).status, 'none');
          assert.equal(recorder.messages.length, 1);
          continue;
        }
        const who = await send(origin + '/auth/session', {headers: {cookie}});
        assert.equal(who.status, 200);
        assert.equal((await who.json()).operator.id, ownerId);
        assert.equal((await post({}, {cookie})).status, 403);
        let signed: {nonce: string} | undefined;
        const result = await smoke(async (url, init) => {
          if (init?.method === 'POST') {
            signed = JSON.parse(String(init.body));
            assert.equal((await post({...signed, to:'other@orbit.example.test'})).status, 403);
            assert.equal(recorder.messages.length, 0);
          }
          return send(url, init);
        });
        assert.equal(result.status, 'accepted');
        assert.equal(result.mode, 'recorder');
        assert.equal(result.versionId, versionId);
        assert.ok(signed);
        assert.equal(recorder.messages.length, 1);
        const [message] = recorder.messages;
        assert.equal(message!.messageId, result.providerMessageId);
        assert.equal(message!.messageKey, 'rer-mail-proof:' + signed.nonce);
        assert.equal(message!.to, owner);
        assert.equal(message!.subject, 'Run Edit Run mail check');
        assert.equal((await post(signed)).status, 403);

        const changed = await send(origin + '/api/v1/settings/owner', {method: 'PUT', headers: {...headers, cookie},
          body: JSON.stringify({currentEmail: owner, email: 'updated-owner@orbit.example.test'})});
        assert.equal(changed.status, 200);
        const stale = await post(await signedMailProof(sessionSecret, origin, fingerprint, versionId));
        assert.equal(stale.status, 200);
        assert.equal((await stale.json()).status, 'rejected');
        assert.equal(recorder.messages.length, 1);
      } finally { await runtime.teardown(); }
    }
    return recorder.messages[0]!.messageId;
  } finally { await recorder.close(); }
}
