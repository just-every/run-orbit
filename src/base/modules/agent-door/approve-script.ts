/** The part of the page script that saves a yes, with the requests ticked beside it. Fixed text, as in page-style.ts. */
export const approveScript = `
// Each ticked request is its own decision on the evidence shown beside it. The outcome is shown after the reload.
const NOTE = 'agent-approvals-note';
const went = approval => ['executed', 'executing', 'pending'].includes(approval && approval.state);
// A yes and what came of it are two things: each one that is not done is named, with where it stands.
const stands = {refused: 'did not run', pending: 'waits for another approver', executing: 'still running', uncertain: 'its outcome is not known', rejected: 'was declined', expired: 'had expired'};
const ticked = () => Array.from(document.querySelectorAll('[data-also]:checked'));
// \`atPress\` holds what was ticked when the button was pressed: a tick set later is not part of that yes, one taken back is not either.
async function approveAlso(first, atPress, saving = () => {}) {
  const chosen = atPress.filter(box => box.checked);
  if (!chosen.length) return '';
  const open = [];
  let approved = 0, done = 0;
  for (const box of went(first) ? chosen : []) {
    saving(box);
    try {
      const response = await fetch(box.dataset.also, {method: 'POST', credentials: 'same-origin', keepalive: true, headers: {'Content-Type': 'application/json', 'Accept': 'application/json'}, body: JSON.stringify({revision: JSON.parse(box.dataset.revision), summary_sha256: box.dataset.summary})});
      const answer = await response.json();
      const approval = response.ok && answer.approval, said = approval && approval.approvals.length > 0;
      if (said) approved++;
      if (approval && approval.state === 'executed') done++;
      else open.push(box.dataset.name + ' (' + (!approval ? 'again_from' in answer ? 'nothing ran, it waits again' : 'not approved' : approval.state === 'refused' && !said ? 'had already ended' : stands[approval.state] || approval.state) + ')');
    } catch { open.push(box.dataset.name + ' (no answer came back)'); }
  }
  return !went(first) ? 'This request did not run, so the others you ticked were not approved. They are still waiting.'
    : 'Also approved: ' + approved + ' of ' + chosen.length + '. Done: ' + done + '.' + (open.length ? ' Not done: ' + open.join('; ') + '. Open ' + (open.length === 1 ? 'it' : 'them') + ' to see why.' : '');
}
// The record keeps no address once a request is closed, so only the person who said yes reads here whom it was for.
const ranFor = approval => approval && approval.to ? (approval.did || 'The app carried out the request.') + ' To: ' + approval.to.join(', ') + '.' + (approval.did ? '' : ' Whether it arrived is not known here.') : '';
// A page that is left cannot send the yeses it has not sent yet. So the browser asks first, and until the last one is in, the ids stay
// here for the next page. It reads from the app itself what was saved. Names stay out: somebody else may use this browser next.
const LEFT = 'agent-approvals-left-';
function keepUntilSaved(form, boxes) {
  if (!boxes.length) return {saving() {}, end() {}};
  const key = LEFT + Date.now(), idOf = action => new URL(action, location.href).pathname.split('/')[4], ids = [idOf(form.action), ...boxes.map(box => idOf(box.dataset.also))];
  const ask = event => { event.preventDefault(); event.returnValue = ''; };
  let release = () => {};
  const open = new Promise(done => { release = done; });
  const saving = box => {
    const now = box ? idOf(box.dataset.also) : ids[0];
    status.textContent = 'Saving ' + (ids.indexOf(now) + 1) + ' of ' + ids.length + '. Keep this page open until all are saved.';
    try { localStorage.setItem(key, JSON.stringify({ids, now})); } catch {}
  };
  addEventListener('beforeunload', ask);
  if (navigator.locks) navigator.locks.request(key, () => open);
  saving();
  return {saving, end() { removeEventListener('beforeunload', ask); try { localStorage.removeItem(key); } catch {} release(); }};
}
async function tellLeft(key) {
  const {ids, now} = JSON.parse(localStorage.getItem(key)) || {ids: []};
  const told = document.createElement('div');
  let signedOut = false;
  const read = async id => {
    const response = await fetch('/agents/api/approvals/' + id, {credentials: 'same-origin', headers: {'Accept': 'application/json'}});
    if (response.status === 401) signedOut = true;
    return response.ok ? (await response.json()).approval : null;
  };
  const found = (await Promise.all(ids.map(async id => {
    let approval = await read(id);
    // The one that was on its way when the page closed can still be running in the app.
    for (let tries = 0; id === now && approval && (approval.waits_for_you || approval.state === 'executing') && tries < 4; tries++) {
      told.textContent = 'You left while your answers were being saved. Checking which were…';
      if (!told.isConnected) status.append(told);
      await new Promise(done => setTimeout(done, 1000));
      approval = await read(id);
    }
    return approval;
  }))).filter(Boolean);
  told.remove();
  // Nobody is signed in, or somebody else is: the person who left can still read it, for a day.
  if (signedOut || !found.length && Date.now() - Number(key.slice(LEFT.length)) < 86400000) return;
  localStorage.removeItem(key);
  if (!found.length) return;
  const saved = found.filter(item => !item.waits_for_you && item.approvals.length), waits = found.filter(item => item.waits_for_you), ended = found.filter(item => !saved.includes(item) && !waits.includes(item));
  const lead = document.createElement('p');
  lead.textContent = 'You left while your answers were being saved. ' + saved.length + ' of ' + ids.length + ' were saved.';
  const list = (title, items) => {
    if (!items.length) return [];
    const head = document.createElement('p'), rows = document.createElement('ul');
    head.textContent = title;
    rows.append(...items.map(item => {
      const row = document.createElement('li'), link = document.createElement('a');
      link.href = '/agents/approvals/' + encodeURIComponent(item.id);
      link.textContent = item.name;
      row.append(link, item.state === 'executed' || item.waits_for_you ? '' : ' (' + (stands[item.state] || item.state) + ')');
      return row;
    }));
    return [head, rows];
  };
  status.append(lead, ...list('Saved:', saved), ...list('Not saved. These still wait for you:', waits), ...list('Not saved. These had already ended:', ended));
}
try {
  const note = sessionStorage.getItem(NOTE);
  if (note) { sessionStorage.removeItem(NOTE); status.textContent = note; }
  // A page that is still saving holds its lock. Where it finishes, nothing is left to tell.
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(LEFT))) {
    const tell = () => tellLeft(key).catch(() => {});
    if (navigator.locks) navigator.locks.request(key, tell); else tell();
  }
} catch {}
`
