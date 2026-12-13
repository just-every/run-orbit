import {ensureDeploymentSourceKey} from './source-key.mjs';
import {captureRedirects} from './capture-notices.mjs';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cloudflare, ownerTarget, ownerPlan, ownerWorkerName, ownerDeploy, settleOwnerState, ownerCommand, packageBuild } from './owner-kit/index.mjs';
import { missing, invalid, refuse } from '@runeditrun/rer/errors';
import { withoutLocalSettings } from '@runeditrun/rer/internal/cli/local-env.mjs';

// Optional features are uploaded only when the owner supplies them; deployed
// secrets are kept by name on later deploys.
export const optionalSecrets = ['MAIL_API_KEY', 'SENDGRID_API_KEY', 'MAIL_REPLY_TO', 'CAPTURE_MAIL_ADDRESS', 'SENDGRID_UNSUBSCRIBE_GROUP_ID', 'RER_MAIL_RELAY_SECRET', 'SENDGRID_WEBHOOK_PUBLIC_KEY', 'SENDGRID_PARSE_PUBLIC_KEY', 'ORBIT_ENCRYPTION_KEY', 'OPENAI_API_KEY', 'AI_MODEL', 'AI_INPUT_COST_PER_MILLION', 'AI_OUTPUT_COST_PER_MILLION', 'AI_CACHED_INPUT_COST_PER_MILLION', 'ORBIT_FORM_TURNSTILE_SECRET'];
const required = ['OWNER_EMAIL'];
// Each optional value and the feature it turns on, for the dry run's plain list.
const optionalFeatures = [
 [['MAIL_REPLY_TO', 'SENDGRID_UNSUBSCRIBE_GROUP_ID'], 'Customer outreach', 'Settings → Customer mail sender walks you through both'],
 [['SENDGRID_WEBHOOK_PUBLIC_KEY'], 'Delivery outcomes such as bounces', 'Settings → Delivery outcomes'],
 [['RER_MAIL_RELAY_SECRET'], 'Delivery outcomes through a Run Edit Run event relay, instead of the key above'],
 [['CAPTURE_MAIL_ADDRESS'], 'The Orbit address for capturing mail', 'Capture → Orbit address'],
 [['SENDGRID_PARSE_PUBLIC_KEY'], 'Automatic reply capture through SendGrid Inbound Parse'],
 [['OPENAI_API_KEY', 'AI_MODEL', 'AI_INPUT_COST_PER_MILLION', 'AI_OUTPUT_COST_PER_MILLION', 'AI_CACHED_INPUT_COST_PER_MILLION'], 'AI-written drafts'],
 [['ORBIT_FORM_TURNSTILE_SECRET'], 'Turnstile on published forms', 'Settings → Forms'],
];

export async function declaration(root, env = process.env) {
 let value; try { value = JSON.parse(await readFile(join(root, 'deploy.json'), 'utf8')); } catch { throw invalid('Malformed owner-account deploy declaration deploy.json.'); }
 // The root declaration makes every supported secret available to preflight and
 // --set-secret. Only supplied optional features enter a new upload.
 value.secrets = value.secrets.filter(item => !optionalSecrets.includes(item.binding) || item.binding === 'ORBIT_ENCRYPTION_KEY' || env[item.environment]?.trim());
 // Mail identity is public configuration; provider credentials stay secrets.
 // Managed mail uses the assigned relay; direct deployments retain SendGrid by default.
 for (const name of ['MAIL_PROVIDER', 'MAIL_FROM', 'MAIL_RELAY_URL']) if (env[name]?.trim()) value.vars[name] = env[name].trim();
 // The optional oidc-provider@1 address; left empty, the app keeps email links.
 if (env.IDENTITY_PROVIDER?.trim()) value.vars.IDENTITY_PROVIDER = env.IDENTITY_PROVIDER.trim();
 return value;
}

/** Upload the owned deployment; RER completes the owner claim and token retirement. */
export function orbitDeploy(lifecycle) {
 const deploy = async ({ root, options, store, signal, operationToken, answerInput }) => {
  const environment = options.environment ?? 'production';
  if (options.putBack && !options.dryRun) {
   return ownerCommand(['put-back', '--declaration', 'deploy.json', '--environment', environment, '--version', options.putBack],
    process.env, { cwd: root, signal, notice: line => store.report(line) });
  }
  // rer puts `--answers` values for declared secrets in the environment; the address of a sign-in provider is a variable.
  const provider = answerInput?.answers.IDENTITY_PROVIDER;
  const plan = await declaration(root, { ...(provider ? { IDENTITY_PROVIDER: provider } : {}), ...process.env });
  // Build with the company files rer made from the answers; the checkout keeps its own afterwards.
  await withoutLocalSettings(root, { settings: [answerInput?.inside].filter(Boolean), operationToken, replacements: answerInput?.files ?? {} },
   () => lifecycle.run(root, {}, store, () => {}, signal, { verb: 'build', operationToken }));
  if (options.dryRun) {
   // Validate the real declaration and packaged build against a synthetic target; no provider request.
   const worker = ownerWorkerName(plan.project, environment);
   const artifact = await packageBuild({ root, source: { sha: '0'.repeat(40), tree: '0'.repeat(40) }, runIdentity: { id: '0', attempt: '1' }, productDirectory: '' });
   // The deploy environment carries the Business pairing settings (rer adds them as Worker variables); the plan must see them.
   const preview=ownerPlan({ project: plan.project, environment, worker, origin: `https://${worker}.example.invalid` }, plan, artifact, { env: process.env });
   store.report(`Worker: ${preview.worker}`);
   for(const kind of ['d1','r2','kv','queues'])for(const resource of preview[kind]??[])store.report(`${kind}: ${resource.name} (${resource.binding})`);
   store.report(`Secrets: ${preview.secrets.map(item=>item.binding).join(', ')}`);
   for(const database of preview.d1)for(const migration of database.migrations)store.report(`Migration: ${database.binding}/${migration.name}`);
   const later = optionalFeatures.filter(([names]) => names.every(name => !process.env[name]?.trim()));
   if (later.length) {
    store.report('Optional, not needed to deploy (add one later, only for the feature it turns on):');
    for (const [names, feature, where] of later) store.report(`  - ${feature}: ${names.join(', ')}${where ? ` (${where})` : ''}`);
   }
   store.report('deploy: dry run complete; no deployment occurred and no provider request was made.');
   // rer 0.2.106 plans again only for a hook that returns kit state; this hook validated its own plan, so it hands that plan back.
   return { dryRun: true, deployed: false, plan: preview };
  }
  const absent = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', ...required].filter(name => !process.env[name]?.trim());
  if (absent.length) throw missing(`Deployment needs ${absent.join(', ')}. Nothing was deployed. The README's "Deploy to your Cloudflare account" steps show where to get each value and how to pass it: https://github.com/just-every/run-orbit#deploy-to-your-cloudflare-account`);
  const env = { ...process.env };
  store.addSecrets?.([env.SETUP_TOKEN, env.SENDGRID_API_KEY, ...optionalSecrets.map(name => env[name])].filter(Boolean));
  const api = cloudflare({ accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_API_TOKEN });
  const target = await ownerTarget(api, { project: plan.project, environment });
  await ensureDeploymentSourceKey(api,target.worker,env,store);
  const { execFileSync } = await import('node:child_process');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain', '--untracked-files=no')) throw refuse('Deploy from a committed checkout.');
  const artifact = await packageBuild({ root, source: { sha: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}') }, runIdentity: { id: '0', attempt: '1' }, productDirectory: '' });
  const statePath = join(root, '.rer', 'deploy', `${target.environment}.json`);
  const { retiredSecrets = [] } = await settleOwnerState({ api, target, statePath });
  if (!retiredSecrets.includes('SETUP_TOKEN')) env.SETUP_TOKEN ||= randomBytes(32).toString('hex');
  store.addSecrets?.([env.SETUP_TOKEN].filter(Boolean));
  // Pass the deploy environment so the Business pairing settings reach the Worker, as in the dry run.
  const deployed = ownerPlan(target, { ...plan, secrets: plan.secrets.filter(item => !retiredSecrets.includes(item.binding)) }, artifact, { env });
  // The fingerprint names every declared secret, so retiring the spent token leaves an unchanged build a no-op.
  const declaredSecrets = ownerPlan(target, plan, artifact, { env }).secrets;
  const { receipt, sentSecrets } = await ownerDeploy({ api, target, plan: deployed, artifact, statePath, env, declaredSecrets });
  const setupToken = sentSecrets.includes('SETUP_TOKEN') ? env.SETUP_TOKEN : undefined;
  // Base retires the spent token and records its Worker version. Updates omit it
  // from both the upload and owner claim, including after a process restart.
  // RER's outer deployment controller waits for this exact source, claims the
  // owner using its generated-token custody, and retires the one-use token.
  store.report(`deploy: ${receipt.origin} uploaded. RER will wait for health and claim the owner. Open ${receipt.origin}/signin and request a sign-in link for the owner email.`);
  for (const line of captureRedirects(receipt.origin)) store.report(line);
  // rer reads its kit record from state and redacts the deployed token; it never prints it.
  return { deployed: true, origin: receipt.origin, state: statePath, ...(setupToken ? { setupToken } : {}) };
 };
 // Expose the custom actions that this adapter actually handles.
 return Object.assign(deploy, { acceptsDeployAnswers: true, acceptsPutBackVersion: true });
}
