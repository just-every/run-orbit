import {Hono} from 'hono';
import {escapeHtml as esc, nativePage} from '../delegation/native-page';
import {deny} from '../delegation/protocol';
import type {AuthenticatedOperator} from '../identity';
import {reservedCallbackAuthority} from './callback-authority';
import {reservedReport, reservedTarget, type ReservedTarget} from './reserved-authority';
import {completeReservedAct, openReservedAct} from './reserved';

type Opened = Extract<Awaited<ReturnType<typeof openReservedAct>>, {state:'reserved'}>;
const opportunity = (target: ReservedTarget) => `/app/opportunities/${encodeURIComponent(target.opportunityId)}`;

export function callbackPage(value: Opened, target: ReservedTarget) {
  return nativePage('Customer callback', `<section class="operator-surface">
    <p>${esc(value.limitation)}</p>
    <dl><dt>Number</dt><dd>${esc(value.prepared.destination)}</dd><dt>Prepared opener</dt>
    <dd><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(value.prepared.body)}</pre></dd></dl>
    <p>Open the <a href="${esc(opportunity(target))}">opportunity</a> and choose <strong>Log a call</strong> in Activity. Confirm the customer’s number, then return here to record what happened.</p>
    <form method="post">
      <input type="hidden" name="revision" value="${esc(value.revision)}">
      <label>Outcome <select name="outcome" required>
        <option value="">Choose an outcome</option><option value="unsent">I did not call</option>
        <option value="no_answer">I called and got no answer</option>
        <option value="reply">We spoke</option><option value="stop">They asked us to stop</option>
      </select></label>
      <button type="submit" class="operator-button">Record outcome</button>
    </form>
  </section>`, opportunity(target));
}

export function reservedCallbackRoutes(db: D1Database, authenticate: (request:Request)=>Promise<AuthenticatedOperator|undefined>) {
  const app = new Hono();
  const authority = reservedCallbackAuthority(db);
  const path = '/:opportunityId/reserved/:handoffId';
  app.get(path, async c => {
    const target = reservedTarget.safeParse(c.req.param());
    if (!target.success) return deny(404,'NOT_FOUND');
    const opened = await openReservedAct(db,c.req.raw,authenticate,authority,target.data);
    if (opened.state !== 'reserved') return deny(409,'RESERVED_ACT_UNAVAILABLE');
    return c.html(callbackPage(opened,target.data));
  });
  app.post(path, async c => {
    const target = reservedTarget.safeParse(c.req.param());
    const report = reservedReport.safeParse(await c.req.parseBody());
    if (!target.success) return deny(404,'NOT_FOUND');
    if (!report.success) return deny(400,'INVALID_REQUEST');
    const outcome = await completeReservedAct(db,c.req.raw,authenticate,authority,target.data,report.data);
    if (outcome.state !== 'reported') return deny(409,'RESERVED_ACT_UNAVAILABLE');
    return c.html(nativePage('Callback outcome recorded',`<section class="operator-surface"><p role="status">Your report was recorded.</p>
      <p><a href="${esc(opportunity(target.data))}">Back to opportunity</a></p></section>`, opportunity(target.data)));
  });
  return app;
}
