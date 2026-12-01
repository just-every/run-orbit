import { introGuardScript, introCss } from '../base/hydration/intro-guard';
import { editorLeaf } from "../editor/leaf";
import { fontLinks } from "../core/app/font-head";
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import styles from "../core/app/styles.css?url";
import { NotFoundPage } from "../core/features/public/ui/not-found-page";
import { publicProductConfig } from '../core/app/mounts/public-config';
import { ink } from '../base/theme-frame';
const { name, accentColor } = publicProductConfig;
const accentText = accentColor && ink(accentColor);
const accentStyle = accentColor ? `:root{--orbit-brand-accent:${accentColor};--orbit-brand-accent-text:${accentText};--orbit-brand-accent-weight:${accentText === '#ffffff' ? '75%' : '35%'}}` : null;
export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: name }], links: [...fontLinks, { rel: "stylesheet", href: styles }, { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }] }),
  // Keep DOM paths stable when native navigation replaces the destination leaf.
  component: () => <html lang="en"><head><script dangerouslySetInnerHTML={{ __html: introGuardScript }} /><style>{introCss}</style>{accentStyle && <style>{accentStyle}</style>}<HeadContent /></head><body><div id="orbit-root" style={{ display: "contents" }}><Outlet /></div><Scripts /></body></html>,
  notFoundComponent: editorLeaf(NotFoundPage)
});
