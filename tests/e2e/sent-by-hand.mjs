import {expect} from '@playwright/test';

/** With no mail sender, a person copies the draft, sends it from their own mailbox and says so. Orbit then reads it as that
 * person's send (who, when, not a delivery), asks for no review, and offers no second send. The "Unconfirmed" chip shows
 * only where a deal has a company or several people. */
export async function sendByHand(page,{opportunityId,draftId,loneDealId}){
 // The deal moves on first (To invite -> Invited), which marks its draft for review.
 await page.goto(`/app/opportunities/${opportunityId}`);
 const stage=page.getByTestId('record-details').getByLabel('Stage',{exact:true});
 await stage.selectOption({index:1});
 await expect.poll(async()=>(await (await page.request.get(`/api/v1/drafts/${draftId}`)).json()).draft.isStale).toBe(true);
 await page.reload();
 await expect(page.getByRole('button',{name:/^Unconfirmed/})).toBeVisible();
 await page.goto(`/app/drafts/${draftId}`);
 await page.getByRole('button',{name:'I sent this from my own mailbox',exact:true}).click();
 await expect(page.getByText('said they sent this from their own mailbox')).toBeVisible();
 await expect(page.getByText('Orbit did not send it and has no delivery report.')).toBeVisible();
 await expect(page.getByTestId('sent-message')).toContainText('Your requested follow-up');
 await expect(page.getByRole('button',{name:'I sent this from my own mailbox',exact:true})).toHaveCount(0);
 await expect(page.getByTestId('stale-review')).toHaveCount(0);
 await page.goto(`/app/opportunities/${opportunityId}`);
 const row=page.getByTestId('record-activity').locator('li').filter({hasText:'Your requested follow-up'}).first();
 await expect(row).toContainText('sent by');await expect(row).toContainText('Orbit did not send it');
 await expect(page.getByText('review needed')).toHaveCount(0);
 await expect(page.getByText('not sent',{exact:false})).toHaveCount(0);
 // Orbit made no message and claims no delivery; a second mark is refused.
 expect((await (await page.request.get(`/api/v1/workbench/opportunities/${opportunityId}/messages`)).json()).messages).toEqual([]);
 expect((await page.request.post(`/api/v1/workbench/drafts/${draftId}/sent-by-hand`,{headers:{Origin:new URL(page.url()).origin},data:{}})).status()).toBe(409);
 // A deal with one person and no company has nothing to confirm.
 await page.goto(`/app/opportunities/${loneDealId}`);
 await expect(page.getByRole('list',{name:'People on this deal'})).toBeVisible();
 await expect(page.getByRole('button',{name:/^Unconfirmed/})).toHaveCount(0);
}
