import { expect } from '@playwright/test';
import { contract } from '../contract.mjs';
import { authenticateOperator } from './operator-session.mjs';

contract('SEQUENCE-001', 'operators save, reorder, reload and copy a five-step sequence', async ({ browser, context, page, baseURL }) => {
  await authenticateOperator(context);
  const teammate = await browser.newContext({ baseURL, viewport: { width: 390, height: 900 } });
  try {
    await authenticateOperator(teammate, { owner: true });
    await sequenceLibraryJourney(page, await teammate.newPage());
  } finally {
    await teammate.close();
  }
});

async function sequenceLibraryJourney(seller, teammate) {
  const title = 'Discovery sequence';
  const savedButton = page => page.getByRole('button', { name: /^Discovery sequence (Private|Workspace)/ });
  const preview = page => page.getByRole('region', { name: 'Sequence preview' });
  const steps = [
    ['email', 'Email', '0', ''],
    ['wait', 'Wait', '2', ''],
    ['call', 'Call task', '1', 'Ask about timing.'],
    ['meeting', 'Meeting', '3', 'Review the timeline.'],
    ['linkedin', 'Manual LinkedIn', '1', 'Follow up manually.'],
  ];
  await seller.goto('/app/settings/mail/library');
  const notificationPolls = [];
  const observePoll = request => {
    if (new URL(request.url()).pathname === '/api/v1/notifications' &&
      new URL(request.frame().url()).pathname === '/app/settings/mail/sequences') notificationPolls.push(request.method());
  };
  seller.on('request', observePoll);
  await seller.getByRole('link', { name: 'Sequences', exact: true }).click();
  await expect(seller.getByRole('heading', { name: 'Sequences', exact: true })).toBeVisible();
  await seller.getByLabel('Sequence name').fill(title);
  for (const [kind, label, delay, instructions] of steps) {
    await seller.getByRole('combobox', { name: 'Step type', exact: true }).selectOption(kind);
    await seller.getByRole('button', { name: 'Add step', exact: true }).click();
    const step = seller.getByRole('group', { name: new RegExp(' · ' + label + '$') });
    await step.getByLabel('Business-day delay').fill(delay);
    if (instructions) await step.getByLabel('Instructions').fill(instructions);
  }
  await seller.getByLabel('Email subject').fill('Agree on next steps');
  await seller.getByLabel('Email body').fill('Thanks for your time.\nWhen would you like to meet?');
  await seller.getByRole('button', { name: 'Save sequence', exact: true }).click();
  await expect(seller.getByRole('status')).toHaveText('Saved revision 1.');

  await teammate.goto('/app/settings/mail');
  await teammate.getByRole('link', { name: 'Sequences' }).click();
  await expect(teammate.getByRole('button', { name: 'New sequence' })).toBeVisible();
  await expect(savedButton(teammate)).toHaveCount(0);

  await seller.getByRole('button', { name: 'Move step 5 up' }).click();
  await seller.getByRole('button', { name: 'Move step 4 up' }).click();
  const previewWrites = [];
  const observeWrite = request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) previewWrites.push(request.method());
  };
  seller.on('request', observeWrite);
  await seller.getByRole('button', { name: 'Preview sequence' }).click();
  const ordered = ['Email', 'Wait', 'Manual LinkedIn', 'Call task', 'Meeting'];
  await expect(preview(seller).locator('li strong')).toHaveText(ordered);
  await expect(preview(seller).locator('li span')).toHaveText([
    'Business day 0 · 0-day delay', 'Business day 2 · 2-day delay', 'Business day 3 · 1-day delay',
    'Business day 4 · 1-day delay', 'Business day 7 · 3-day delay',
  ]);
  seller.off('request', observeWrite);
  expect(previewWrites).toEqual([]);
  await seller.getByRole('combobox', { name: 'Visibility', exact: true }).selectOption('workspace');
  await seller.getByRole('button', { name: 'Save new revision' }).click();
  await expect(seller.getByRole('status')).toHaveText('Saved revision 2.');
  await seller.reload();
  await savedButton(seller).click();
  await seller.getByRole('button', { name: 'Preview sequence' }).click();
  await expect(preview(seller).locator('li strong')).toHaveText(ordered);
  await expect(preview(seller).locator('li span').last()).toHaveText('Business day 7 · 3-day delay');
  await seller.getByRole('combobox', { name: 'Saved revisions', exact: true }).selectOption('1');
  await expect(seller.getByRole('region', { name: 'Revision 1 · ' + title }).locator('li strong')).toHaveText(steps.map(step => step[1]));

  await teammate.reload();
  await savedButton(teammate).click();
  await expect(preview(teammate).locator('li strong')).toHaveText(ordered);
  await expect(teammate.getByRole('combobox', { name: 'Saved revisions', exact: true })).toHaveCount(0);
  await teammate.getByRole('button', { name: 'Copy sequence' }).click();
  await expect(teammate.getByRole('status')).toHaveText('Private copy saved.');
  await expect(teammate.getByRole('combobox', { name: 'Visibility', exact: true })).toHaveValue('private');
  await teammate.getByLabel('Email subject').fill('My edited subject');
  await teammate.getByRole('button', { name: 'Save new revision' }).click();
  await expect(teammate.getByRole('status')).toHaveText('Saved revision 2.');
  await savedButton(teammate).click();
  await expect(preview(teammate)).toContainText('Agree on next steps');
  await expect(preview(teammate).locator('li strong')).toHaveText(ordered);
  expect(await teammate.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  seller.off('request', observePoll);
  expect(notificationPolls).toEqual([]);
}
