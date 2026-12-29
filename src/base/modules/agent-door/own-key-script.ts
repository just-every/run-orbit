/** Fixed program for the own-agent page, run after pageScript in the same script. The key arrives in one answer and is only ever put into the page as text. */
export const ownKeyScript = `
{
  const form = document.querySelector('[data-own-key-form]');
  const made = document.querySelector('[data-own-key-made]');
  const put = (id, text) => { document.getElementById(id).textContent = text; };
  const refusals = {
    forbidden: 'Only an owner can make a key. Your role may have changed.',
    person_proof_required: 'To make a key, open this app from your Business first. That shows it is you.',
    step_up_required: 'To make a key, confirm it is you first. Reload this page and ask for the link.',
    unauthenticated: 'You are signed out. Sign in and try again.',
    key_unavailable: 'No key was issued. Reload Keys and check your access.',
    name: 'Give the agent a name of at most ' + form.elements.name.maxLength + ' characters.'
  };
  const forms = [form, ...document.querySelectorAll('[data-own-key-replace]')];
  const buttons = forms.map(item => item.querySelector('button[type="submit"]'));
  for (const item of forms) item.addEventListener('submit', async event => {
    event.preventDefault();
    if (buttons.some(button => button.disabled)) return;
    buttons.forEach(button => button.disabled = true);
    const days = Number(item.elements.days.value), old = item.dataset.ownKeyReplace;
    const body = old ? {replace: old, days} : {name: form.elements.name.value, access: form.elements.access.value, days};
    status.textContent = old ? 'Replacing the key…' : 'Making the key…';
    try {
      const response = await fetch(item.action, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', 'Accept': 'application/json'}, body: JSON.stringify(body)});
      const answer = await response.json();
      if (!response.ok) {
        if (old && answer.code === 'key_unavailable') return checkKeys('This replacement could not be made.', old);
        const message = refusals[answer.field] || refusals[answer.code];
        if (!message) throw new Error();
        status.textContent = message;
        status.focus();
        buttons.forEach(button => button.disabled = false);
        return;
      }
      put('key-address', answer.connect.address);
      put('key-token', answer.key.token);
      put('key-claude-code', answer.connect.claude_code);
      put('key-codex', answer.connect.codex);
      put('key-connection', answer.connect.name);
      put('key-id', answer.key.id);
      if (old) {
        put('replaced-id', old);
        made.querySelector('[data-replaced]').hidden = false;
      }
      const ends = new Date(answer.key.ends_at);
      made.querySelector('[data-key-ends]').textContent = 'The key of ' + answer.key.name + ' ends on ' + new Intl.DateTimeFormat(undefined, {day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit'}).format(ends) + '.';
      status.textContent = '';
      document.querySelector('[data-own-key-make]').hidden = true;
      document.querySelector('[data-own-key-list]').hidden = true;
      made.hidden = false;
      document.getElementById('made-title').focus();
    } catch {
      checkKeys('The result is unknown.', old);
    }
  });
  function checkKeys(message, old) {
    // Stop on a stale list would stop the successor too.
    document.querySelector('[data-own-key-list]').hidden = true;
    document.querySelector('[data-own-key-make]').hidden = true;
    status.textContent = message + (old
      ? ' Note key ID ' + old + ' and reload. If it is still active, replace it there. If you lost the new key, find the active key that replaced this ID and replace it again. Never guess from a name. '
      : ' Reload and check whether a new agent was added. Stop it only if you can identify it and did not save its key. ');
    const reload = document.createElement('a');
    reload.href = location.pathname;
    reload.textContent = 'Reload Keys';
    status.append(reload);
    status.focus();
  }
  // A trip back through browser history must not reveal a one-time answer again.
  window.addEventListener('pagehide', () => { put('key-token', ''); put('key-codex', ''); });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  made.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-own-key-done')) { location.reload(); return; }
    const text = document.getElementById(button.dataset.copy);
    try { await navigator.clipboard.writeText(text.textContent); button.textContent = 'Copied'; }
    catch { getSelection().selectAllChildren(text); button.textContent = 'Selected: copy it yourself'; }
  });
}
`
