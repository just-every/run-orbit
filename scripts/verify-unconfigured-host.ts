import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {request} from 'node:http';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {testState} from '../tests/support/test-state';

async function withHostedWorker<T>(port: number, vars: Record<string, string>, verify: (get: (path: string) => Promise<{status: number | undefined; body: string}>, diagnostics: () => string) => Promise<T>) {
  const bindings = Object.entries({AUTH_ORIGIN: '', ...vars}).flatMap(([name, value]) => ['--var', `${name}:${value}`]);
  const child = spawn(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'dev', '--config', 'dist/server/wrangler.json',
    '--local', '--persist-to', resolve(testState()), '--port', String(port),
    '--inspector-port', process.env.ORBIT_INSPECTOR_PORT ?? '0', ...bindings,
  ], {stdio: ['ignore', 'ignore', 'pipe'], env: {...process.env, CI: '1', WRANGLER_WRITE_LOGS: 'false'}});
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });

  const get = (path: string) => new Promise<{status: number | undefined; body: string}>((resolve, reject) => {
    const req = request(`http://127.0.0.1:${port}${path}`, {headers: {Host: 'fresh-install.example'}}, response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({status: response.statusCode, body}));
    });
    req.on('error', reject);
    req.end();
  });

  try {
    for (let attempt = 0; attempt < 100 && child.exitCode === null; attempt++) {
      const lobby = await get('/').catch(() => undefined);
      if (lobby?.status === 200) return await verify(get, () => stderr);
      await wait(100);
    }
    throw new Error('Emitted Worker did not serve its Lobby on the assigned host.');
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await exited;
    }
  }
}

export async function verifyUnconfiguredHost(port: number) {
  return withHostedWorker(port, {}, async get => {
    assert.equal((await get('/health')).status, 200);
    const signIn = await get('/signin');
    assert.equal(signIn.status, 200);
    assert.match(signIn.body, /not configured/);
    assert.equal((await get('/auth/session')).status, 503);
    assert.equal((await get('/api/v1/workbench')).status, 401);
    return {publicHost: true, signIn: 200, authConfigured: false, privateApi: 401};
  });
}

export async function verifyInvalidProviderConfiguration(port: number) {
  const syntheticCredential = crypto.randomUUID();
  const cases: {vars: Record<string, string>; diagnostic: string}[] = [
    {vars: {OPENAI_API_KEY: syntheticCredential}, diagnostic: 'AI_MODEL is required'},
    {vars: {OPENAI_API_KEY: syntheticCredential, AI_MODEL: 'configured'}, diagnostic: 'AI_INPUT_COST_PER_MILLION is required'},
    {vars: {ORBIT_ENCRYPTION_KEY: syntheticCredential}, diagnostic: 'ORBIT_ENCRYPTION_KEY must be'},
  ];
  for (const {vars, diagnostic} of cases) {
    await withHostedWorker(port, vars, async (get, diagnostics) => {
      const health = await get('/health');
      assert.equal(health.status, 500, diagnostic);
      assert.ok(!health.body.includes(syntheticCredential), 'Health errors must keep configured credentials private.');
      for (let attempt = 0; attempt < 20 && !diagnostics().includes(diagnostic); attempt++) await wait(100);
      assert.ok(diagnostics().includes(diagnostic), `Worker diagnostics should report: ${diagnostic}`);
      assert.ok(!diagnostics().includes(syntheticCredential), 'Worker diagnostics must keep configured credentials private.');
    });
  }
  return 'Partial provider configuration fails health checks with actionable diagnostics';
}
