import {plainStop} from '../agent-door/reply-reading';

/** A row whose dropped column may hold a request to stop. The note's own words are never kept. `email` is null when the row names nobody. */
export interface NotedStop {row:number;column:string;email:string|null}

// A status word says this alone in its cell. In a sentence, "stop", "spam" and "complaint" can mean anything.
const alone = /^(?:unsub(?:scribe[ds]?)?(?: me)?|opt(?:ed)? ?out|dnc|stop(?:ped)?|suppressed|spam(?: ?report)?|complaint|complained|do(?:n['’]?t| not) (?:contact|e ?mail|mail|send|write)|(?:remove|take) (?:me|us)(?: off)?|no (?:more )?(?:e ?mails?|mails?))$/i;
const inSentence = new RegExp(`\\b(?:${[
  'unsub(?:scribe[ds]?)?|opt(?:s|ed|ing)? ?out|dnc',
  "(?:do(?:n['’]?t| not)|not to) (?:contact|(?:e ?mail|mail|write)(?! (?:the|an?|it|this|that|back)\\b))|(?:never|no longer) (?:contact|e ?mail|mail|write to)",
  "(?:not to|never|must not|mustn['’]?t|should not|shouldn['’]?t) be (?:contacted|e ?mailed|mailed|written to)|do(?:n['’]?t| not) send (?:[a-z]+ ){1,4}any ?more",
  '(?:ask|want|tell|told|request|beg|like|wish)[a-z]*(?: [a-z]+){0,3} to stop(?! (?:by|at|in|over|off)\\b)|sa(?:ys|id) (?:please )?stop(?! (?:by|at|in|over|off)\\b)',
  '(?:ask|want|request|like|wish)[a-z]*(?: [a-z]+){0,2} to be (?:unsubscribed|removed|deleted|taken off|left alone)|ask[a-z]* not to (?:receive|get)',
  '(?:want|wish|ask|request)[a-z]*(?: for)? no (?:more |further )?(?:e ?mails?|mails?|newsletters?|marketing|contact)',
  '(?:please|pls) no (?:e ?mails?|mails?|newsletters?|marketing)|no (?:e ?mails?|mails?|newsletters?|marketing) (?:please|pls)',
  '(?:want|take|keep|get|come)[a-z]* (?:[a-z]+ ){0,3}off (?:[a-z]+ ){0,2}list|take (?:me|us|him|her|them) off(?= ?(?:[.,;!)]|$))|(?:withdrew|withdrawn|withdraws|revoked) (?:[a-z]+ ){0,2}consent',
  '(?:mark|report|flag)[a-z]*(?: [a-z]+){0,3} as spam',
].join('|')})\\b`,'i');
// "Not unsubscribed" and "never opted out" are no request. Neither is a bus stop.
const denied = /\b(?:(?:not|never|without)(?: yet| been)*|n['’]t) (?:unsub(?:scribe[ds]?)?|opt(?:ed)? ?out)\b|\b(?:one|non|bus|tram|full|pit) stop\b/gi;
const elsewhere = /[a-z][a-z+.-]*:\/\/\S+|mailto:\S+|[^\s<>",;:()]+@[^\s<>",;:()]+/gi;
// Lone words of a letter that are ordinary values in a column. Spanish "baja" is also a low priority.
const ordinary = /^(?:end|quit|cease|baja)$/i;

/** Someone's note about a customer, in the words of a customer's own letter. */
const asLetter = (note:string) => note.replace(/\b(?:doesn|didn)['’]?t\b|\b(?:does|did) not\b/gi,"don't").replace(/\b(want|ask|prefer|like|need)s\b/gi,'$1').replace(/\bwishes\b/gi,'wish')
  .replace(/\b(?:his|her|their)(?= (?:e ?mail|address|details?|data|number|info|records?)\b)/gi,'my').replace(/\b(?:him|her|them)\b/gi,'me').replace(/\bfrom us\b/gi,'from you').replace(/\bour(?= (?:e ?mails?|mails?|letters?|newsletters?|messages?)\b)/gi,'your');

function noteAsksToStop(cell:string) {
  const text = cell.replace(elsewhere,' ').replace(/\s+-+\s+/g,'. ').replace(/[_-]+/g,' ').replace(denied,' ').replace(/[^\S\n]+/g,' ').trim(), whole = text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu,'');
  if (!whole || ordinary.test(whole)) return false;
  return alone.test(whole) || inSentence.test(text) || plainStop('',asLetter(text));
}

// A column called "Unsubscribed" or "Do not contact" asks the question itself, and its cells answer it.
const question = /^(?:(?:has|is|was|email|contact|lead|date) )?(?:unsub(?:scribed?)?|opt(?:ed)? ?out|dnc|do not (?:contact|e ?mail|mail)|stop(?:ped)?|suppressed|spam(?: report)?|complaint|complained)(?: (?:at|on|date|time|flag|status))?$/;
const answersNo = /^(?:no|none|not?\b.*|never|false|n|n\/?a|nil|null|unknown|(?:still )?subscribed|active|\d{1,4}[a-z]?|[^\p{L}\p{N}]*)$/iu, answersYes = /^(?:1|✓|✔|☑)$/;
// A second copy of the email itself carries the company's own opt-out line.
const ourOwnMail = /^(?:subject(?: line)?|(?:email |message )?(?:body|text)|message|content|template|preview|snippet|footer|signature)$|\bhtml\b/;

/** Reads the cells of one dropped column. The same words are read once, however many rows repeat them. */
export function stopNotes(label:string) {
  if (ourOwnMail.test(label)) return () => false;
  const asked = question.test(label), known = new Map<string,boolean>();
  return (raw:string) => {
    const cell = raw.trim();
    if (!cell) return false;
    let found = known.get(cell);
    if (found===undefined) known.set(cell,found = asked && (answersYes.test(cell) || !answersNo.test(cell)) || noteAsksToStop(cell));
    return found;
  };
}
