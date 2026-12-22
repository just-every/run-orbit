import assert from 'node:assert/strict';
import type {CaptureSecurityProofContext} from './agent-door-capture-security-proof';

type Door = CaptureSecurityProofContext['door'];
const path = (origin: string, id: string) => origin + '/agents/api/approvals/' + id;

/** The request as the person's own page reads it. */
export async function requestShown(door: Door, origin: string, cookie: string, id: string) {
  return (await (await door.handle(new Request(path(origin, id), {headers: {Cookie: cookie}})))!.json() as any).approval;
}
/** Answer it as the page does: with the revision, summary and effect it showed. */
export async function answerRequest(door: Door, origin: string, cookie: string, id: string, shown: any, action: 'approve' | 'reject' = 'approve') {
  return (await door.handle(new Request(path(origin, id) + '/' + action, {
    method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: shown.revision, summary_sha256: shown.summary_sha256, yes: shown.yes}),
  })))!;
}
export async function approve(door: Door, origin: string, cookie: string, id: string) {
  const shown = await requestShown(door, origin, cookie, id), approved = await answerRequest(door, origin, cookie, id, shown);
  assert.equal(approved.status, 200, await approved.clone().text());
  return shown.summary;
}
