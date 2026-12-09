import { ownerDeploy as publicOwnerDeploy } from '@runeditrun/rer/deploy';
import { orbitDeploy } from './deploy.mjs';

// rer's isolated deploy loads this adapter inside its networkless build container, which sets the committed source's
// identity. There the hook must only prepare the product through rer's public ownerDeploy; the operator's trusted
// controller uploads it and claims the owner. Every other run (own-account and operator-trusted deploys) keeps Orbit's
// own deploy, which plans, uploads and keeps the deployed secrets.
export const isolatedBuild = () => process.env.RER_BUILD_SOURCE_SHA !== undefined;

// The container has no sibling jobs to queue behind, so it runs the build that `build:app` queues.
const isolatedLifecycle = {
 async run(root, _input, store, _onApp, signal) {
  await store.run('Building your application', 'pnpm', ['exec', 'vite', 'build', '--logLevel', 'warn'], { cwd: root, signal, step: 'build' });
 },
};

export function ownerDeploy(path, lifecycle) {
 return isolatedBuild() ? publicOwnerDeploy(path, isolatedLifecycle) : orbitDeploy(lifecycle);
}
