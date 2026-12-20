import assert from 'node:assert/strict';

const authorize='/delegation/authorize';

/** Read the native review in the session that will submit the approval. */
export async function reviewedConsent(query,get){
 const page=await get(authorize+'?'+new URLSearchParams(query));
 assert.equal(typeof page.status==='function'?page.status():page.status,200,'Native delegation review failed');
 const review=(await page.text()).match(/name="review" value="([^"]+)"/)?.[1];
 assert.ok(review,'Native delegation review is missing');
 return {...query,review,duration:'30-days'};
}

export async function authorizeInBrowser(api,origin,query){
 const form=await reviewedConsent(query,path=>api.get(path));
 return api.post(authorize,{headers:{Origin:origin},form,maxRedirects:0});
}

export async function readConsentForm(page){
 const form=page.locator('form[action="/delegation/authorize"]');
 await form.locator('select[name="duration"]').selectOption('30-days');
 return form.evaluate(node=>Object.fromEntries(new FormData(node)));
}
