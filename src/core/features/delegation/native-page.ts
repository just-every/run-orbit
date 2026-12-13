import { publicProductConfig } from '../../app/mounts/public-config';
import type {Context} from 'hono';
import type {ContentfulStatusCode} from 'hono/utils/http-status';
import {operatorMenu,type NavItem} from '../operator/ui/nav';
export const escapeHtml=(value:unknown)=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!));
const menuLink=(item:NavItem,current:NavItem|undefined)=>`<a href="${escapeHtml(item.path)}"${item===current?' aria-current="page"':''}>${escapeHtml(item.label)}</a>`;
const back='<span aria-hidden="true">← </span>NOW';

/** Server-rendered operator screens use the console's menu for their parent page. */
export function nativePage(title:string,body:string,parent='/delegation/settings'){
 const menu=operatorMenu(parent),name=escapeHtml(publicProductConfig.name);
 const settings=menu.mode==='settings';
 const links=menu.items.map(item=>menuLink(item,menu.current)).join('');
 const end=menu.end?menuLink(menu.end,menu.current):'';
 const eyebrow=settings?'<p class="operator-eyebrow"><a href="/app/settings/team">Settings › Team</a></p>':'';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} · ${name}</title><link rel="stylesheet" href="/operator-native.css"></head><body><div class="operator-shell ob-app">
<a class="operator-skip-link" href="#operator-main">Skip to content</a>
<header class="operator-header" data-menu="${menu.mode}">
<a class="operator-mark" href="/app" aria-label="${name} home"><span class="ob-brand"><img class="ob-mark" src="/brand/mark.svg" alt="" width="34" height="34"><span class="ob-brand-name" data-rer-name>${name}</span></span></a>
<nav aria-label="${escapeHtml(menu.label)}" class="operator-nav">${settings?`<a class="operator-nav__back" href="/app">${back}</a><span class="operator-nav__label" aria-hidden="true">Settings</span>`:''}${links}</nav>
<div class="operator-header__end">${end}<form class="operator-signout" action="/auth/signout" method="post"><button class="operator-back-link">Sign out</button></form></div>
<button class="operator-menu-toggle" type="button" aria-expanded="false" aria-controls="operator-menu-sheet">Menu</button>
<nav id="operator-menu-sheet" class="operator-menu-sheet" aria-label="${escapeHtml(menu.label)}" hidden>${settings?`<a class="operator-menu-sheet__back" href="/app">${back}</a><p class="operator-menu-sheet__label" aria-hidden="true">Settings</p>`:''}${links}${end}<hr><form action="/auth/signout" method="post"><button>Sign out</button></form></nav>
</header>
<div class="operator-menu-scrim" aria-hidden="true" hidden></div>
<main id="operator-main" tabindex="-1" class="operator-main"><header class="operator-titlebar"><div>${eyebrow}<h1>${escapeHtml(title)}</h1></div></header>${body}</main>
</div><script>
(()=>{
 const toggle=document.querySelector('.operator-menu-toggle'),sheet=document.getElementById('operator-menu-sheet'),scrim=document.querySelector('.operator-menu-scrim');
 const show=(open,refocus)=>{toggle.setAttribute('aria-expanded',String(open));sheet.hidden=!open;scrim.hidden=!open;if(open)sheet.querySelector('a,button').focus();else if(refocus)toggle.focus();};
 toggle.addEventListener('click',()=>show(sheet.hidden,false));
 scrim.addEventListener('click',()=>show(false,true));
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!sheet.hidden){event.preventDefault();show(false,true);}});
 sheet.addEventListener('click',event=>{if(event.target.closest('a'))show(false,false);});
})();
</script></body></html>`;}
export function nativeList(value:string){const values=JSON.parse(value) as unknown[];return values.length?`<ul>${values.map(item=>`<li>${escapeHtml(item)}</li>`).join('')}</ul>`:'<p>None</p>';}

export function nativeError(context:Context,code:string,status:ContentfulStatusCode){
 return context.req.header('Accept')?.includes('text/html')
  ? context.html(nativePage('Request could not be completed',`<p role="alert">${escapeHtml(code.replaceAll('_',' ').toLowerCase())}. No successful change was confirmed.</p><a href="/delegation/settings">Return to connected applications</a>`),status)
  : context.json({error:{code,message:code}},status);
}
