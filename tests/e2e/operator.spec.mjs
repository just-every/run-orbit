import {taskActivityJourney} from './task-activity.mjs';
import {readableMergeReview} from './readable-merge.mjs';
import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { contract } from "../contract.mjs";
import { authenticateOperator } from "./operator-session.mjs";

function watchFailures(page, expectedConsoleErrors = []) {
  const failures = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !expectedConsoleErrors.some((expected) => message.text().includes(expected))) {
      failures.push(`console: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
  page.on("requestfailed", (request) => failures.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`));
  return failures;
}

async function expectNoHorizontalOverflow(page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function openOpportunity(page) {
  await page.goto("/app", { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Open Fieldhouse Studio workspace" }).click();
  await expect(page.getByTestId("next-action")).toBeVisible();
}

test.describe("authenticated operator UI", () => {
  test.beforeEach(async ({ context }) => {
    await authenticateOperator(context);
  });

  contract("OPP-006", "the desktop NOW queue applies persisted filters before ordered results", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const failures = watchFailures(page);
    await page.goto("/app", { waitUntil: "networkidle" });

    await expect(page.getByTestId("now-queue")).toBeVisible();
    const {opportunities}=await (await page.request.get('/api/v1/opportunities/now')).json();
    const ordered=[...opportunities].sort((a,b)=>b.score-a.score || (b.lastContributingSignalAt??'').localeCompare(a.lastContributingSignalAt??'') || a.id.localeCompare(b.id));
    expect(await page.locator('.operator-queue-card > a').evaluateAll(links=>links.map(link=>link.getAttribute('href')))).toEqual(ordered.map(row=>`/app/opportunities/${row.id}`));
    await expect(page.locator(".operator-queue-card").first()).toContainText("Ordering proof X");
    // The filters sit behind one Filter control; each set filter shows as a chip.
    await page.getByRole("button", { name: /^Filter/ }).click();
    await page.getByLabel("Filter by owner").selectOption("unassigned");
    await expect(page.getByText("Fieldhouse Studio workspace", { exact: true })).toHaveCount(0);
    await expect(page.locator(".operator-queue-card")).toHaveCount(3);
    await expect(page.getByRole("list", { name: "Applied filters" })).toContainText("Owner: Unassigned");
    await page.getByLabel("Filter by owner").selectOption("");
    const stageFilter = page.getByLabel("Filter by stage");
    const firstPersistedStage = await stageFilter.locator("option").nth(1).getAttribute("value");
    expect(firstPersistedStage).toBeTruthy();
    const stageResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/v1/opportunities/now" && url.searchParams.get("stageId") === firstPersistedStage;
    });
    await stageFilter.selectOption(firstPersistedStage);
    await stageResponse;
    const bandResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/v1/opportunities/now" && url.searchParams.get("band") === "high";
    });
    await page.getByLabel("Filter by band").selectOption("high");
    await bandResponse;
    await expect(page.locator(".operator-queue-card")).toHaveCount(4);
    await expectNoHorizontalOverflow(page);
    expect(failures).toEqual([]);

    // A fresh booking crosses a band: the ordinary queue and deal badge name
    // that signed event, while the expanded evidence still carries its subject.
    const unique = randomUUID(), origin = new URL(page.url()).origin;
    const inventory = await (await page.request.get('/api/v1/workbench')).json();
    const created = await page.request.post('/api/v1/workbench/opportunities', {headers:{Origin:origin},data:{
      title:`Booking cause ${unique}`,companyName:`Synthetic booking ${unique}`,contactName:'Synthetic booking contact',
      email:`synthetic-orbit-${unique}@example.test`,stageId:inventory.stages[0].id,valueCents:100
    }});
    expect(created.status()).toBe(201);
    const {id} = await created.json(), sourceId = randomUUID();
    const connected = await page.request.put(`/api/v1/sources/${sourceId}`, {headers:{Origin:origin},data:{name:`Synthetic booking ${unique}`,enabled:true}});
    expect(connected.status()).toBe(200);
    const {secret} = await connected.json(), type = 'meeting.booked', subject = `Customer booking ${unique}`;
    const body = JSON.stringify({eventId:unique,type,subject,occurredAt:new Date().toISOString(),record:{type:'opportunity',id}});
    const timestamp = String(Math.floor(Date.now()/1000));
    const signature = createHmac('sha256',secret).update(`${timestamp}.${body}`).digest('hex');
    const accepted = await page.request.post(`/api/v1/signals/${sourceId}`, {headers:{'Content-Type':'application/json','X-Orbit-Timestamp':timestamp,'X-Orbit-Signature':signature},data:body});
    expect(accepted.status()).toBe(201);
    await page.goto('/app', {waitUntil:'networkidle'});
    const cause = type.replaceAll('.', ' ').replace(/^./, letter => letter.toUpperCase());
    const booking = page.getByRole('link', {name:`Open Booking cause ${unique}`,exact:true});
    await expect(booking.locator('.operator-queue-card__reason > span')).toHaveText(cause);
    await booking.click();
    await expect(page.locator('.r-why .r-chip')).toHaveText(cause);
    const evidence = page.getByTestId('contributing-evidence');
    await evidence.locator('summary').click();
    await expect(evidence).toContainText(subject);
    await expectNoHorizontalOverflow(page);
    expect(failures).toEqual([]);
  });

  contract("OPP-007", "the mobile NOW queue exposes each persisted queue reason", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const failures = watchFailures(page);
    await page.goto("/app", { waitUntil: "networkidle" });

    await expect(page.getByText("Observed form submission and meeting booking")).toBeVisible();
    await expect(page.getByText("Why NOW").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(failures).toEqual([]);
  });

  contract("OPP-002", "the desktop opportunity detail keeps independent fields visible", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const failures = watchFailures(page);
    await openOpportunity(page);

    // OR3: stage and owner are values in Details; score, band, queue and lifecycle read in Recorded details.
    const details = page.getByTestId("record-details");
    await expect(details.getByLabel("Stage", { exact: true }).locator("option:checked")).toHaveText("Qualified");
    await expect(details.getByLabel("Owner", { exact: true }).locator("option:checked")).toHaveText("Maya Patel");
    await expect(page.getByTestId("contributing-evidence").locator("summary")).toContainText("score 92");
    const recorded = page.getByTestId("recorded-details");
    await recorded.locator("summary").click();
    await expect(recorded).toContainText("Needs attention · Open deal · score 92, High priority");
    await expectNoHorizontalOverflow(page);
    expect(failures).toEqual([]);
  });

  contract("OPP-004", "each score contribution opens its saved signal on mobile and desktop", async ({ page, playwright }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const failures = watchFailures(page);
    await openOpportunity(page);

    const evidence = page.getByTestId("contributing-evidence");
    await evidence.locator("summary").click();
    await expect(evidence).toContainText("Used for this recommendation");
    await expect(page.getByTestId("next-action")).toContainText("Write follow-up");
    const sample = JSON.parse(readFileSync(new URL("../fixtures/orbit-sample.v1.json", import.meta.url), "utf8"));
    const [deal, otherDeal] = sample.opportunities;
    const { opportunity } = await (await page.request.get(`/api/v1/opportunities/${deal.id}`)).json();
    const contributions = opportunity.evaluation.contributions;
    expect(contributions.map(item => item.signalId).sort()).toEqual(sample.signals.map(signal => signal.id).sort());
    // The browser fixture shifts the sample dates forward. The deal supplies those persisted times.
    expect(new Set(contributions.map(item => item.occurredAt)).size).toBe(2);
    expect(otherDeal.companyId).toBe(deal.companyId);
    const sharedSubject = sample.signals[0].subject;
    await expect(page.locator(".r-next-line")).toHaveText(opportunity.recommendation.explanation ?? sharedSubject);
    await expect(evidence.getByRole("button", { name: sharedSubject, exact: true })).toHaveCount(2);

    const panel = evidence.getByRole("region", { name: "Saved signal evidence" });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      for (const item of contributions) {
        const signal = sample.signals.find(signal => signal.id === item.signalId);
        const source = sample.signalSources.find(source => source.id === signal.sourceId).name;
        const kind = signal.type.split(/[_.-]/).map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
        const row = evidence.getByRole("listitem").filter({ has: page.getByText(kind, { exact: true }) });
        const toggle = row.getByRole("button", { name: sharedSubject, exact: true });
        await expect(row).toContainText(source);
        await expect(row.locator("b")).toHaveText(`${item.contribution > 0 ? "+" : ""}${item.contribution}`);
        const path = `/api/v1/opportunities/${deal.id}/signals/${signal.id}`;
        const response = page.waitForResponse(response => new URL(response.url()).pathname === path);
        await toggle.click();
        const saved = await response;
        expect(saved.ok()).toBe(true);
        expect((await saved.json()).signal).toMatchObject({
          id: signal.id, subject: sharedSubject, source, occurredAt: item.occurredAt,
          confidence: signal.confidence, linkingBasis: signal.linkingBasis,
        });
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(panel).toHaveCount(1);
        await expect(row.getByRole("region", { name: "Saved signal evidence" })).toBeVisible();
        await expect(panel.getByText(signal.id, { exact: true })).toBeVisible();
        await expect(panel.getByText(source, { exact: true })).toBeVisible();
        await expect(panel.getByText(signal.confidence, { exact: false })).toBeVisible();
        const occurred = panel.locator("time");
        await expect(occurred).toHaveAttribute("datetime", item.occurredAt);
        await expect(occurred).toHaveText(await row.locator(":scope > time").innerText());
        await expect(panel.getByText("Exact Email", { exact: true })).toBeVisible();
        await expectNoHorizontalOverflow(page);
      }
      await page.screenshot({ path: info.outputPath(`evidence-${width}.png`), fullPage: true });
      await evidence.getByRole("button", { expanded: true }).click();
      await expect(panel).toHaveCount(0);
    }

    const signalId = sample.signals[0].id;
    const foreign = await page.request.get(`/api/v1/opportunities/${otherDeal.id}/signals/${signalId}`);
    expect(foreign.status()).toBe(404);
    expect(await foreign.json()).toEqual({ error: "That signal is unavailable for this deal." });
    const anonymous = await playwright.request.newContext({ baseURL: new URL(page.url()).origin });
    try {
      const refused = await anonymous.get(`/api/v1/opportunities/${deal.id}/signals/${signalId}`);
      expect(refused.status()).toBe(401);
    } finally {
      await anonymous.dispose();
    }
    expect(failures).toEqual([]);
  });

  contract("RECORD-005", "the mobile opportunity timeline shows metadata and orders out-of-order notes with ID ties", async ({ browser, page }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const failures = watchFailures(page);
    await openOpportunity(page);

    const timeline = page.getByTestId("recorded-details");
    await timeline.locator("summary").click();
    await expect(timeline).toContainText("Occurred");
    await expect(timeline).toContainText("Recorded");
    await expect(timeline).toContainText("Actor Website form (Source)");
    await expect(timeline).toContainText("source Signals");

    const opportunityId = new URL(page.url()).pathname.split('/').at(-1);
    const recordPath = `/api/v1/records/opportunity/${opportunityId}`;
    // A newer event arrives before an older one, then a late event ties the first.
    const notes = [
      { text: 'synthetic-orbit-timeline-tie-one', occurredAt: '2026-01-03T09:00:00.000Z' },
      { text: 'synthetic-orbit-timeline-earlier', occurredAt: '2026-01-02T09:00:00.000Z' },
      { text: 'synthetic-orbit-timeline-tie-two', occurredAt: '2026-01-03T09:00:00.000Z' },
    ];
    for (const note of notes) {
      const response = await page.request.post(`${recordPath}/entries`, {
        headers: { Origin: new URL(page.url()).origin }, data: { kind: 'note', ...note },
      });
      expect(response.ok(), await response.text()).toBe(true);
      note.id = (await response.json()).id;
    }
    expect(new Set(notes.map(note => note.id)).size).toBe(3);
    const expected = [...notes].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.id.localeCompare(b.id));
    const ids = new Set(notes.map(note => note.id));
    const readTimelines = async () => {
      const recordsResponse = await page.request.get(recordPath);
      expect(recordsResponse.ok()).toBe(true);
      const recordsTimeline = (await recordsResponse.json()).timeline.filter(entry => ids.has(entry.id));
      expect(recordsTimeline.map(entry => ({ id: entry.id, occurredAt: entry.occurred_at, text: JSON.parse(entry.payload_json).text }))).toEqual(expected);
      const opportunityResponse = await page.request.get(`/api/v1/opportunities/${opportunityId}`);
      expect(opportunityResponse.ok()).toBe(true);
      const opportunityTimeline = (await opportunityResponse.json()).opportunity.timeline.filter(entry => ids.has(entry.id));
      expect(opportunityTimeline.map(entry => ({ id: entry.id, occurredAt: entry.occurredAt, text: entry.payload.text }))).toEqual(expected);
      return { records: recordsTimeline.map(entry => entry.id), opportunity: opportunityTimeline.map(entry => entry.id) };
    };
    const initialReads = await readTimelines();

    await page.reload({ waitUntil: 'networkidle' });
    const activity = page.getByTestId('record-activity');
    const noteRows = activity.locator('.r-feed > li[id^="entry-"]').filter({ hasText: 'synthetic-orbit-timeline-' });
    await expect(noteRows).toHaveCount(3);
    expect(await noteRows.evaluateAll(rows => rows.map(row => row.id))).toEqual(expected.map(note => `entry-${note.id}`));
    expect(await noteRows.locator('.r-entry-title').allTextContents()).toEqual(expected.map(note => note.text));
    await expectNoHorizontalOverflow(page);
    await activity.screenshot({ path: info.outputPath('timeline-390.png') });
    const phoneOrder = await noteRows.evaluateAll(rows => rows.map(row => row.id));
    const phoneReads = await readTimelines();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(noteRows).toHaveCount(3);
    expect(await noteRows.evaluateAll(rows => rows.map(row => row.id))).toEqual(expected.map(note => `entry-${note.id}`));
    expect(await noteRows.locator('.r-entry-title').allTextContents()).toEqual(expected.map(note => note.text));
    await expectNoHorizontalOverflow(page);
    await activity.screenshot({ path: info.outputPath('timeline-1440.png') });
    const desktopReads = await readTimelines();
    await info.attach('timeline-order.json', { contentType: 'application/json', body: JSON.stringify({
      created: notes, expected, initialReads, phoneReads, desktopReads, phoneOrder,
      desktopOrder: await noteRows.evaluateAll(rows => rows.map(row => row.id)),
      desktopFits: await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    }, null, 2) });
    expect(failures).toEqual([]);
    await taskActivityJourney(browser, info);
  });

  contract("ACTION-004", "the desktop draft editor saves D1 state and surfaces a revision conflict", async ({ browser, page }, info) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const failures = watchFailures(page);
    const issued = await authenticateOperator(page.context());
    const draftHref = `/app/drafts/${issued.draft.id}`;

    const secondContext = await browser.newContext({ baseURL: `http://127.0.0.1:${process.env.ORBIT_BROWSER_PORT ?? 8722}` });
    await authenticateOperator(secondContext);
    const staleEditor = await secondContext.newPage();
    const staleFailures = watchFailures(staleEditor, ["the server responded with a status of 409"]);
    await staleEditor.goto(draftHref, { waitUntil: "networkidle" });

    await page.goto(draftHref, { waitUntil: "networkidle" });
    await expect(page.getByTestId("draft-recipient")).toHaveValue(issued.draft.recipientEmail);
    await expect(page.getByTestId("draft-subject")).toHaveValue(issued.draft.subject);
    await expect(page.getByTestId("draft-body")).toHaveValue(issued.draft.body);
    await page.getByText("Audit details", {exact:true}).click();
    const metadata = page.getByText("Draft history").locator("..");
    const {operators}=await (await page.request.get('/api/v1/settings')).json();
    await expect(metadata).toContainText(operators.find(operator=>operator.id===issued.draft.authorId).display_name);
    await expect(metadata.getByRole('link')).toHaveAttribute('href',`/app/opportunities/${issued.draft.opportunityId}`);
    await expect(metadata).toContainText("Created");
    await expect(metadata).toContainText("Last updated");
    const savedRecipient = ["synthetic-orbit-2", "example.test"].join("@");
    const savedSubject = "Persisted operator subject";
    const savedBody = `Persisted operator edit ${Date.now()}.`;
    await page.getByTestId("draft-recipient").fill(savedRecipient);
    await page.getByTestId("draft-subject").fill(savedSubject);
    await page.getByTestId("draft-body").fill(savedBody);
    const refreshedOpportunity = page.waitForResponse(response => response.url().endsWith(`/api/v1/opportunities/${issued.draft.opportunityId}`) && response.request().method() === "GET");
    await page.getByTestId("save-draft").click();
    await (await refreshedOpportunity).finished();
    await expect(page.getByText(/Saved revision \d+\. Your changes are saved\./)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("draft-recipient")).toHaveValue(savedRecipient);
    await expect(page.getByTestId("draft-subject")).toHaveValue(savedSubject);
    await expect(page.getByTestId("draft-body")).toHaveValue(savedBody);

    const newPage = await page.context().newPage();
    const newPageFailures = watchFailures(newPage);
    await newPage.goto(draftHref, { waitUntil: "networkidle" });
    await expect(newPage.getByTestId("draft-recipient")).toHaveValue(savedRecipient);
    await expect(newPage.getByTestId("draft-subject")).toHaveValue(savedSubject);
    await expect(newPage.getByTestId("draft-body")).toHaveValue(savedBody);
    await newPage.close();

    await staleEditor.getByTestId("draft-body").fill(`Conflicting operator edit ${Date.now()}.`);
    await staleEditor.getByTestId("save-draft").click();
    await expect(staleEditor.getByText("The draft changed or is stale. Reload it before editing.")).toBeVisible();
    await staleEditor.getByRole("button", { name: "Reload saved draft" }).click();
    await expect(staleEditor.getByTestId("draft-recipient")).toHaveValue(savedRecipient);
    await expect(staleEditor.getByTestId("draft-subject")).toHaveValue(savedSubject);
    await expect(staleEditor.getByTestId("draft-body")).toHaveValue(savedBody);
    await expectNoHorizontalOverflow(page);
    expect(failures).toEqual([]);
    expect(newPageFailures).toEqual([]);
    expect(staleFailures).toEqual([]);
    await secondContext.close();
    await readableMergeReview(browser,page,issued.draft,info);
  });
});
