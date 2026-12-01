import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';

export async function reviewSequence({page, contactable, blocked}) {
  const eligible = page.getByRole('checkbox', {name: `Select ${contactable.name}`, exact: true});
  await eligible.check();
  await page.getByRole('checkbox', {name: `Select ${blocked.name}`, exact: true}).check();
  await page.getByRole('button', {name: 'Sequence builder', exact: true}).click();
  const builder = page.getByRole('region', {name: 'Sequence builder'});
  await builder.getByRole('button', {name: 'New sequence'}).click();
  await builder.getByLabel('Sequence name').fill('Customer check-in');
  const first = builder.getByRole('group', {name: 'Email step 1'});
  await first.getByLabel('Subject').fill('Checking in, {{contact.name}}');
  await first.getByLabel('Body').fill('Hello {{contact.name}}. How is your project going?');
  await builder.getByRole('button', {name: 'Add email step'}).click();
  const second = builder.getByRole('group', {name: 'Email step 2'});
  await second.getByLabel('Subject').fill('Following up');
  await second.getByLabel('Body').fill('You can reply from {{contact.email}}.');
  await builder.getByRole('button', {name: 'Save sequence version'}).click();
  await builder.getByRole('button', {name: 'Review selected contacts'}).click();
  await expect(builder.getByRole('list', {name: 'Excluded contacts'})).toContainText(`${blocked.name} · Do not contact`);
  await builder.getByText(`Email 1 · Checking in, ${contactable.name}`, {exact: true}).click();
  const openEmail = builder.locator('details[open]');
  await expect(openEmail.getByText(`To ${contactable.email} · Opt-out on`, {exact: true})).toBeVisible();
  await expect(openEmail.getByLabel('Body')).toHaveValue(`Hello ${contactable.name}. How is your project going?`);
  const edited = 'Here is the revised note you asked for.\nCan we talk on Friday?';
  await openEmail.getByLabel('Body').fill(edited);
  const pending = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/sequences/approvals');
  await builder.getByRole('button', {name: 'Save batch approval'}).click();
  const response = await pending;
  expect(response.status()).toBe(201);
  const {id, sequence} = await response.json();

  // Reload and reopen through Contacts to verify the persisted approval, not the editor state.
  await page.reload();
  await expect(eligible).toBeVisible();
  await page.getByRole('button', {name: 'Sequence builder', exact: true}).click();
  await builder.getByLabel('Saved approvals').selectOption(id);
  const saved = builder.getByRole('region', {name: 'Saved sequence approval'});
  await expect(saved.getByRole('heading')).toHaveText('Saved approval for Customer check-in · version 1');
  await saved.getByText(`Email 1 · Checking in, ${contactable.name}`, {exact: true}).click();
  await expect(saved.getByText(edited)).toBeVisible();
  await expect(saved).not.toContainText(blocked.name);
  await page.setViewportSize({width: 390, height: 844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const persisted = await page.request.get(`/api/v1/sequences/approvals/${id}`);
  expect(persisted.ok()).toBe(true);
  const approval = await persisted.json();
  expect(approval.sequence).toEqual({...sequence, version: 1});
  expect(approval.recipients).toHaveLength(1);
  expect(approval.recipients[0]).toMatchObject({contactId: contactable.id, messages: [
    {step: 1, to: contactable.email, body: edited, hash: expect.stringMatching(/^[0-9a-f]{64}$/)},
    {step: 2, to: contactable.email, body: `You can reply from ${contactable.email}.`, hash: expect.stringMatching(/^[0-9a-f]{64}$/)},
  ]});
  for (const {hash, ...content} of approval.recipients[0].messages) {
    const bound = JSON.stringify({sequenceId: sequence.id, version: sequence.version, contactId: contactable.id, ...content});
    expect(hash).toBe(createHash('sha256').update(bound).digest('hex'));
  }
}
