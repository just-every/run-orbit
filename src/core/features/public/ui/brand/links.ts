/** Where the public site points outside itself. Orbit's canonical source is `rer-project.json`'s sourceRepository; the
 * docs are the site's own /docs. */
export const siteLinks = {
  /** The run site's contract page: every clause of the product target and how far the code has come. */
  contract: "/contract",
  /** The product site's footer only; a company's own installation never shows it. */
  partOf: "https://justevery.com/orbit/",
  source: "https://github.com/just-every/run-orbit",
  licence: "https://github.com/just-every/run-orbit/blob/main/LICENSE"
} as const;
