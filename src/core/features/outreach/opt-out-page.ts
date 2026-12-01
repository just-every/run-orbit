import { pageStyle } from '../../../base/page-style';
import { publicProductConfig } from '../../app/mounts/public-config';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));

/** Deliberately discloses no mailbox, contact, message or other recipient. */
export function optOutPage(state:'confirm'|'done'|'invalid'|'unavailable'){
 const name=escapeHtml(publicProductConfig.name);
 const heading=state==='confirm'?'Stop emails from this installation?':state==='done'?'You’re unsubscribed':state==='invalid'?'This link is unavailable':'Please try again shortly';
 const message=state==='confirm'?'Confirm below to stop emails to the recipient of this message. Opening this page has changed nothing.':state==='done'?'Emails to this message’s recipient have been stopped, including scheduled messages. You can close this page.':state==='invalid'?'This link could not be verified. No contact details are shown.':'The installation could not confirm your request. Please try this link again.';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${heading} · ${name}</title><style>${pageStyle}body{font-family:system-ui,sans-serif;display:grid;place-items:center}main{box-sizing:border-box;width:min(100%,36rem);padding:clamp(1.25rem,5vw,3rem);background:var(--rer-surface,#fff);border:1px solid #dce1e8;border-radius:1rem}h1{font-size:clamp(1.7rem,5vw,2.2rem);line-height:1.2}small{color:#526075}button{font:inherit;font-weight:650;color:#fff;background:#243b53;border:0;border-radius:.5rem;min-height:48px;padding:.8rem 1.2rem;cursor:pointer}form{margin:1.5rem 0}</style></head><body><main><small>${name.toUpperCase()} · EMAIL PREFERENCES</small><h1>${heading}</h1><p${state==='done'?' role="status"':''}>${message}</p>${state==='confirm'?'<form method="post"><button type="submit">Unsubscribe</button></form><p><small>This stops only this message’s recipient. It does not change anyone else’s preferences.</small></p>':''}</main></body></html>`;
}
