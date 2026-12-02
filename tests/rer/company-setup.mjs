import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { browserAPI } from './browser-api.mjs';
import { freePort } from './checkout.mjs';
import { localOwnerSignIn } from './sign-in.mjs';

export async function companySetup(checkout, browser) {
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const owner = 'fresh@example.test', name = 'Alder Workshop & Design';
  const about = 'Made-to-order fixtures for independent shops.';
  const company = {
    about, offers: [{ name: 'Retail fixture design' }, { name: 'Display installation' }],
    timeZone: 'America/Los_Angeles', currency: 'CAD', locale: 'en-CA',
    email: 'sales@alder.example', phone: '+1 (604) 555-0100', website: 'alder.example',
  };
  const answers = '.rer/company-answers.json';
  await mkdir(join(checkout.root, '.rer'), { recursive: true });
  await writeFile(join(checkout.root, answers), JSON.stringify({ OWNER_EMAIL: owner, APP_NAME: name, company }), { mode: 0o600 });
  const setup = async () => {
    const result = await checkout.rer(['setup', '--answers', answers, '--port', String(port), '--non-interactive']);
    assert.equal(result.code, 0, 'Company setup must succeed with a private answers file');
  };
  await setup();
  const profile = await readFile(join(checkout.root, 'src/first-run.json'), 'utf8');
  const visitor = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const staff = await browser.newContext();
  try {
    await checkout.serve(['dev']).then(dev => dev.ready);
    const lobby = await visitor.newPage();
    assert.equal((await lobby.goto(origin))?.status(), 200);
    await expect(lobby.getByRole('heading', { level: 1 }).getByText(name, { exact: true })).toBeVisible();
    await expect(lobby.getByText(about, { exact: true })).toBeVisible();
    assert.deepEqual(await lobby.getByRole('list', { name: 'What we offer' }).getByRole('listitem').allTextContents(), company.offers.map(offer => offer.name));
    for (const href of ['mailto:sales@alder.example', 'tel:+16045550100', 'https://alder.example']) {
      await expect(lobby.locator(`a[href="${href}"]`)).toBeVisible();
    }
    assert.equal((await visitor.request.get(origin + '/api/v1/settings')).status(), 401);

    const page = await staff.newPage();
    await localOwnerSignIn(page, origin, checkout.root);
    assert.equal(new URL(page.url()).pathname, '/app');
    await expect(page.getByTestId('now-queue')).toBeVisible();
    const { workspace, stages } = await browserAPI(page, '/api/v1/settings');
    assert.deepEqual([workspace.name, workspace.timezone, workspace.currency], [name, company.timeZone, company.currency]);
    assert.deepEqual(stages.map(stage => stage.name), ['New', 'Qualified', 'Proposal']);
    assert.equal((await browserAPI(page, '/api/v2/access/workspaces'))[0].name, name);
    const deal = await browserAPI(page, '/api/v1/workbench/opportunities', 'POST', {
      title: 'Alder sample deal', stageId: stages[0].id, valueCents: 123456,
      contactName: 'Alder sample contact', email: 'buyer@alder.example',
    });
    const readDeal = async () => (await browserAPI(page, `/api/v1/opportunities/${deal.id}`)).opportunity;
    assert.equal((await readDeal()).valueCents, 123456);
    const edited = await browserAPI(page, '/api/v1/settings', 'PUT', {
      name: 'Alder Sales', timezone: workspace.timezone, currency: workspace.currency,
      workingHours: JSON.parse(workspace.working_hours_json), staleIntervalDays: workspace.stale_interval_days,
      awaitingResponseWorkingDays: workspace.awaiting_response_working_days, freeMailDomains: JSON.parse(workspace.free_mail_domains_json),
    });
    assert.equal(edited.workspace.name, 'Alder Sales');
    assert.equal((await checkout.stop('dev')).code, 143);

    await setup();
    assert.equal(await readFile(join(checkout.root, 'src/first-run.json'), 'utf8'), profile);
    await checkout.serve(['dev']).then(dev => dev.ready);
    await localOwnerSignIn(page, origin, checkout.root);
    assert.equal((await browserAPI(page, '/api/v1/settings')).workspace.name, 'Alder Sales');
    assert.equal((await readDeal()).valueCents, 123456);
  } finally {
    await visitor.close();
    await staff.close();
    await checkout.stop('dev');
  }
}
