/** What a customer's letter says about being written to. Two answers only.
 * A plain request to stop is settled here and never left to a judgment. A
 * letter that could be a refusal is settled by whoever read it: a word list
 * cannot tell "I'm not free on Tuesday" from "please do not write again". */

const plain = (text:string) => text.replace(/ß/g,'ss').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/['’‘`´]/g,'');
const words = (text:string) => ' '+plain(text).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
const split = (text:string,at:RegExp) => plain(text).split(at).map(words).filter(line=>line.trim());
const ourLines = (sent:readonly string[]) => new Set(sent.flatMap(text=>text.split('\n')).map(line=>words(line).trim()));
const topic = (subject:string) => subject.replace(/^\s*((re|aw|fwd?|wg|rv|antw)\s*:\s*)+/i,'');

/** The customer's own words, without the mail their program quoted around them. */
function ownText(body:string, ours:Set<string>) {
  const lines = body.replace(/\r\n?/g,'\n').split('\n')
    .filter(line=>!/^\s*>/.test(line) && !(words(line).trim().includes(' ') && ours.has(words(line).trim())));
  // Outlook and phones quote without a mark. Everything under the header is the earlier mail.
  const header = lines.findIndex((line,index)=>/^\s*-{2,}\s*(original message|ursprungliche nachricht|mensaje original|forwarded message)/.test(plain(line))
    || /^\s*(from|von|de)\s*:/.test(plain(line)) && lines.slice(index+1,index+5).some(next=>/^\s*(sent|date|gesendet|datum|enviado|fecha)\s*:/.test(plain(next))));
  return (header<0 ? lines : lines.slice(0,header)).join('\n').trim();
}

// A whole message or subject that is only the command.
const command = /^ (please |pls |bitte |por favor )?(stop|stop it|stop now|stop this|unsubscribe|unsubscribe me|unsub|remove|remove me|opt out|optout|end|quit|cease|abmelden|abmeldung|abbestellen|austragen|stopp|baja|de baja|dar de baja|cancelar suscripcion)( now| please| pls| bitte| por favor| thanks| thank you| danke| gracias)* $/;

// The same command as a clause of its own: "I never signed up for this, stop."
const bare = /^ (please |pls |bitte |por favor |and |so |just |now )*(stop|stop it|stop now|stop this|unsubscribe|remove|remove me|remove us|opt out|abmelden|austragen|abbestellen|baja|basta de correos)( now| please| pls| immediately| bitte| sofort| por favor| ya)* $/;

const end = '(?= $)', start = '(?<=^ )';
const again = '(again|any ?more|ever|in future|in the future)';
const write = '(contact|e ?mail|write|write to|message|mail|disturb|spam|reach out to|follow up with|get in touch with|approach|bother)';
const mails = '(e ?mails?|mails?|messages?|letters?|newsletters?|communications?|correspondence|marketing|spam)';
const lists = '(lists?|database|mailings?|mailing lists?|system|records|files|crm|contacts|newsletter|distribution|campaigns?|sequence|e ?mails?)';
const post = '(e ?mails?|mails?|nachrichten|post|werbung|newsletter|zuschriften)';
const verteiler = '(verteiler|mailverteiler|mailingliste|adressliste|liste|newsletter|datenbank|kartei)';
const nieMehr = '(nicht mehr|nie mehr|nie wieder|niemals wieder|nicht wieder|nicht noch einmal|nicht weiter|nicht langer|kunftig nicht|zukunftig nicht)';
const correos = '(correos?|e ?mails?|mensajes?|mails?|comunicaciones|publicidad|cartas)';

// Requests about being written to at all, each with its own verb and object, so
// that a letter which only contains "not", "stop" or "cancel" stays a letter.
const requests = [
  // English
  `(?<! (i|we|they|you|who|why|people|customers|clients) )(do not|dont|never|not to|must not|may not|should not|shouldnt|shall not)( ever| please| want you to| wish you to| to)* ${write} (me|us|here|this address|my|our)`,
  `(do not|dont|never|not to|must not|may not|should not|shouldnt|shall not|no longer)( ever| please| to)* ${write}( me| us)? ${again}`,
  `(do not|dont|never)( ever| please)* (contact|e ?mail|write|message|write back|reach out|get in touch|follow up)${end}`,
  `(do not|dont|never|not to|no need to)( ever| please)* (follow up|reach out|get in touch|write back|come back|call or write)( with| to)?( me| us)? ${again}`,
  `(?<! (i|we|they|you|who|why) )(do not|dont|never|not to)( ever| please)* send( me| us)?( any| more| further| other)+( of)?( these| those| your| such)* ${mails}`,
  `(?<! (i|we|they|you|who|why) )(do not|dont|never|not to)( ever| please)* send (me|us)( these| those| your| such)+ ${mails}`,
  `(?<! (i|we|they|you|who|why) )(do not|dont|never|not to)( ever| please)* send( me| us)? anything( else| more| further)?( again)?${end}`,
  `(not|never) (be |to be |being )?(contacted|e ?mailed|written to|messaged) ${again}`,
  `you (have been|were|are being|are) (\\w+ )?(asked|told|requested) to stop`,
  `(not|never|dont|no longer) (want|wish) to be on (your|this|the|any)( \\w+){0,2}? lists?`,
  `(not|never|dont|no longer) (want|wish)( to have)?( any| further| more)* contact (with|from) you`,
  `(prefer|like|want|rather|ask|asked|wish)( \\w+){0,2}? not (to )?be (contacted|e ?mailed|written to|messaged|approached)`,
  `(ask|asked|asking|requested|told)( you| twice| again| now| already| before| times| several| two| three)* to be (unsubscribed|left alone|(taken off|removed from|deleted from)( \\w+){0,3}? ${lists})`,
  `${start}(please |just |now )*stop (this|it|that) (now|immediately|at once|right now|today|or)`,
  `${start}(please )?(remove|delete|unsubscribe) from( \\w+){0,2}? ${lists}`,
  `(stop|quit|cease|discontinue|refrain from) (all |any |this |these |the |your |with )*(contacting|e ?mailing|writing|messaging|bothering|spamming|harassing|pestering)`,
  `(stop|quit|cease|discontinue|end) (all |any |this |these |those |the |your |further |with )*(${mails}|contact)`,
  `(stop|quit|cease)( sending| mailing)( me| us)?( any| more| these| those| this| your| all| such| the| so many)*( ${mails}| stuff| things| them| it)?${end}`,
  `(stop|quit|cease) sending( me| us)?( any| more| these| those| this| your| all| such| the| so many)* ${mails}`,
  `cease and desist`,
  `(please|pls|kindly) (just |now )*stop( now| it| this| that| immediately| doing this| doing that| at once)*${end}`,
  `(remove|delete|erase|strike|scrub|unlist|take) (me|us)( please)?${end}`,
  `(remove|delete|erase|strike|scrub|take|get|drop|keep) (me|us|my|our|this)( \\w+){0,2}? (from|off|out of)( \\w+){0,3}? ${lists}`,
  `(?<! (did|have) you )(remove|delete|erase|destroy) (all )?(of )?(my|our) (?!(old|previous|wrong) )(\\w+ )?(e ?mail|address|details?|data|number|information|records?)`,
  `lose (my|our) (e ?mail|address|details|number)`,
  `(want|wish|like|need|ask|asked|asking|trying)( to| me| us)* (unsubscribe|opt out|be removed|be left alone|be taken off)`,
  `how (do|can|to|could)( i| we)? (unsubscribe|opt out)`,
  `please (unsubscribe|opt (me|us) out)`,
  `(unsubscribe|unsub) (me|us)`, `opt (me|us) out`,
  `leave (me|us) (alone|in peace|the hell)`, `(leave|let) (me|us) be${end}`,
  `no (more|further) (${mails}|contact)`,
  `(not|dont|never|no longer) (want|wish|care|like|need)( \\w+){0,3}? (hear from you|be contacted|be e ?mailed|be written to|further contact)`,
  `(not|dont|never|no longer) (want|wish|care|like|need)( to receive| to get| receiving| getting)?( any| more| your| these| such| further| all| this| the| of)* ${mails}`,
  `(not|dont|didnt|never) (consent|consented|subscribe|subscribed|agree|agreed|sign up|signed up|ask|asked) (to|for)( any| your| these| such| being| receive)* (${mails}|contacted)`,
  `(withdraw|revoke) (my|our) consent`,
  `(fuck|piss|sod|bugger) off`, `${start}(please |just |now )*(go away|get lost)`,
  // German
  `(schreib\\w*|kontaktier\\w*|mail\\w*|belastig\\w*|schick\\w*|send\\w*|ruf\\w*)( sie| du| ihr)? (mir|mich|uns|an mich|an uns)( bitte| doch| ab sofort| in zukunft| kunftig)* (${nieMehr}|nichts mehr|kein\\w* ${post} mehr)`,
  `melden? (sie sich|dich)( bitte| bei mir| bei uns)* ${nieMehr}`,
  `(${start}|(bitte|mochten?|will|wollen|wunschen?) (\\w+ ){0,6}?)${nieMehr} (\\w+ ){0,3}?(schreiben|anschreiben|kontaktieren|mailen|anmailen|belastigen|melden|kontaktiert|angeschrieben|belastigt)`,
  `bitte (\\w+ ){0,3}?(mich|mir|uns) nicht (\\w+ )?(kontaktieren|anschreiben|schreiben|mailen|belastigen)`,
  `(kontaktieren sie|kontaktiere|schreiben sie|schreib|belastigen sie|belastige) (mich|mir|uns)( bitte)? (nicht|nie)`,
  `(mochten?|will|wollen|wunschen?) (\\w+ ){0,3}?(keine|keinen) (weiteren )?(${post}|kontakt)`,
  `(bitte|schicken sie|senden sie|schreiben sie) (\\w+ ){0,2}?(keine|keinen) (weiteren )?(${post}|kontakt)(?! (erhalten|bekommen|gefunden) )`,
  `${start}(bitte )?(keine weiteren|keinen weiteren|kein weiterer) (${post}|kontakt)`, `${start}keine? (${post}|kontakt) mehr`,
  `(mochten?|will|wollen) (\\w+ ){0,3}?nichts (mehr )?(\\w+ ){0,3}?(horen|bekommen|erhalten|zu tun)`,
  `(lassen|lass|lasst)( sie)? (mich|uns)( bitte| doch| endlich| einfach)* (in ruhe|in frieden)`,
  `(streichen|streich|entfernen|entfern|loschen|losch)( sie)?( bitte)? (mich|uns)`,
  `(nehmen|nimm)( sie)?( bitte)? (mich|uns|meine \\w+|diese \\w+)( bitte| sofort)* (aus|von|raus|heraus)`,
  `(mich|uns|meine (e ?)?(mail ?)?adresse|diese adresse)( bitte| sofort)* (aus|von) (\\w+ ){1,3}?${verteiler}`,
  `raus aus (\\w+ )?${verteiler}`, `aus (\\w+ ){1,3}?${verteiler} (genommen|entfernt|gestrichen|geloscht|ausgetragen|raus)`,
  `(sehen sie|sieh)( bitte)? von (\\w+ ){1,3}?(${post}|zusendungen|kontakt\\w*|anfragen)( \\w+)? ab`,
  `von (\\w+ ){0,3}?(${post}|zusendungen|kontakt\\w*|anfragen) (abzusehen|absehen)`,
  `(melden sie|meld|tragen sie|trag)( bitte)? (mich|uns)( bitte| \\w+ ${verteiler})* (ab|aus)`,
  `(mochten?|will|wollen|wurden?) (mich|uns)( bitte| hiermit| gerne?)* (abmelden|austragen)`,
  `${verteiler} (\\w+ )?(abmelden|abbestellen|abbestelle|austragen|kundigen)`, `(abmelden|abmeldung|austragen) (von|vom|aus) (\\w+ )?${verteiler}`,
  `verschon\\w*( sie)? (mich|uns)`, `verbitte (mir|uns)`, `(mir|mich|uns) ${nieMehr} zu (schreiben|kontaktieren|mailen|belastigen)`,
  `(stellen|stell|stellt)( sie)? (\\w+ ){0,3}?(zusendung\\w*|${post}|kontaktaufnahme) (\\w+ ){0,4}?ein${end}`,
  `(loschen|losche|loscht|losch|entfernen|entfernt|entfern|streichen|streicht|streich)( sie)?( bitte)?( alle)? (meine|unsere) (?!(alten?|falschen?) )(\\w+ )?(daten|adresse|e ?mail\\w*|mail\\w*|kontaktdaten|nummer)`,
  `(meine|unsere) (daten|adresse|e ?mail\\w*|mailadresse|kontaktdaten) (\\w+ ){0,3}?(loschen|entfernen|streichen)`,
  `(horen sie|hor|hort)( bitte| endlich| sofort)*( damit)? auf( mit| mir| uns| zu| damit|${end})`, `unterlassen sie`,
  `(widerspreche|widerrufe) (\\w+ ){0,4}?(werbung|kontakt\\w*|nutzung|verarbeitung|verwendung|einwilligung|speicherung|zusendung)`,
  // Spanish
  `(no|nunca|jamas) (me|nos) (escrib(a|an|as)|contact(e|en|es)|molest(e|en|es))`,
  `(no|nunca|jamas) (me|nos) (mand(e|en|es)|envi(e|en|es))( \\w+)? (mas|nada|${correos})`,
  `(no|nunca|jamas) (me |nos )?vuelv(a|an|as) a (escrib|contact|mand|envi|molest)\\w*`,
  `(no|nunca) escrib(a|an|as) (mas|nunca)`, `(no|nunca) (contacten?|molesten?) mas`,
  `(dejen?|dejad|deja|paren?|parad|para|cesen?) (ya )?de (escribir|contactar|molestar)(me|nos)?`,
  `(dejen?|dejad|deja|paren?|parad|para|cesen?) (ya )?de (enviar|mandar)(me|nos)?( mas| sus| estos| tantos)* (${correos}|cosas)`,
  `(dejen?|deja|dejad)(me|nos) (en paz|tranquil\\w*)`,
  `no (quiero|queremos|deseo|deseamos) (que (me|nos) (\\w+ a )?(escrib|contact|mand|envi|molest)\\w*|recibir( mas| sus| ningun| ninguna| estos| este tipo de)* (${correos}|nada)|mas ${correos}|saber (nada )?(mas )?de (ustedes|usted|vosotros|ti)|ser contactad\\w*)`,
  `(no|ni un) mas ${correos}`, `ningun contacto mas`,
  `(darme|darnos|denme|denos|dennos|deme|dame|dadme|me den?|nos den?) (por favor )?(ya )?de baja`,
  `(solicito|pido|quiero|queremos) (mi|la|nuestra) baja${end}`, `(dar|den|de) de baja (mi|nuestro|nuestra|este|esta) (correo|direccion|e ?mail|cuenta de correo)`,
  `(borr(e|en|a|ar)|elimin(e|en|a|ar)|quit(e|en|a|ar)|suprim(a|an|ir)|saquen?|saca|sacar) (\\w+ )?(mis datos|mi correo|mi direccion|mi e ?mail|nuestros datos|nuestra direccion|nuestro correo)`,
  `(quiero|queremos|deseo|deseamos)( \\w+)? dejar de recibir`, `no autoriz\\w+ (el uso|que|a que)`, `no (me |nos )?insist(a|an|as)( mas)?${end}`,
  `(quiten?|saquen?|borren?|eliminen?|retiren?|quita|saca|borra|elimina|retira)(me|nos)( por favor)?( de (su|sus|la|tu|esta|vuestra) \\w+|${end})`,
  `que (me|nos) (borr|elimin|quit|saqu|den de baja)\\w*( de (su|sus|la|tu|esta|vuestra) \\w+|${end})`,
  `no (quiero|queremos|deseo|deseamos) recibir (mas )?(informacion|ofertas|noticias|novedades)`,
  `(solicito|pido|quiero|queremos) (mi|la|nuestra) baja (de|en) (mi|su|la|nuestro|esta) (correo|lista|e ?mail|boletin|base)`,
  `(retiro|revoco) (mi|nuestro) consentimiento`,
];
const request = new RegExp(` (${requests.join('|')}) `);
// "Not until January" and "not on Tuesday" ask for something other than silence for good.
const pause = / (until|till|before|bis (?!auf weiteres)|hasta|antes de|antes del) ?/;
const narrow = / (except|next week|this week|about the|about that|on (mon|tues|wednes|thurs|fri|satur|sun)day|diese woche|nachste woche|am (montag|dienstag|mittwoch|donnerstag|freitag)|esta semana|la proxima semana|el (lunes|martes|miercoles|jueves|viernes)) /;
const lasting = / (again|any ?more|ever|never|mehr|nie|niemals|wieder|mas|nunca|jamas) /;
// "Please don't stop writing" is the opposite.
const kept = / ((dont|do not|never|not asking you to) (please )?(stop|quit|unsubscribe|remove|delete|cease)|no (dejen?|deja|paren?)) /;

/** Someone plainly asked not to be written to. Nothing an agent says overrides this. */
export function plainStop(subject:string, body:string, sent:readonly string[] = []) {
  const ours = ourLines(sent), own = ownText(body,ours), about = ours.has(words(topic(subject)).trim()) ? '' : topic(subject);
  if ([about,own,own.split('\n').find(line=>line.trim())??''].some(text=>command.test(words(text)))) return true;
  const said = [about,own].flatMap(text=>[...split(text,/[.!?;:¿¡…]+|\n\s*\n/),...split(text,/[.!?;:,¿¡…–—]+|\n\s*\n/)]);
  return said.some(line=>bare.test(line) || request.test(line) && !kept.test(line) && !pause.test(line) && (!narrow.test(line) || lasting.test(line)));
}

const refusal = new RegExp(` (${[
  'off|alone|erase|erasure|forget|forgotten|fewer|less|privacy|withdraw|withdrawal|objection|object|bother|harass|harassing|complaint|unsolicited|unwanted',
  'unsubscribe|unsub|removal|deletion|no|not|never|stop|opt out|opt me out|optout|remove|delete|quit|unlist|block|cancel|decline|pass|reject|uninterested',
  'suppress|suppression|blacklist|exclude|dont|wont|cant|cannot|wouldnt|couldnt|shouldnt|isnt|arent|wasnt|didnt|doesnt|discontinue|disinterested|refuse',
  'wrong person|leave me|go away|get off|get rid of|lose my|mailing list|spam|cease|without|avoid|refrain|end these|end the|out of office|out of the office',
  'nein|nicht|nichts|nie|niemals|kein|keine|keinen|keinem|keiner|ohne|genug|ruhe|abmelden|abbestellen|austragen|verteiler|loschen|absagen|absage|ablehnen',
  'verzichten|widerspruch|widerspreche|datenschutz|belastigung|unterlassen|aufhoren|kundigen|falsche person|reicht|schluss|satt|absehen|abzusehen|zusendung\\w*|raus|interesse|losch\\w*|entfern\\w*|streich\\w*|verschon\\w*|verbitte\\w*|belastig\\w*|werbung|datenbank|abwesend|abwesenheit',
  'hart[oa]s?|olvid\\w*|borr[aeo]\\w*|elimin[aeo]\\w*|quit[ae]\\w*|retir[ae]\\w*|saqu[ae]\\w*|insist[ae]\\w*|molest\\w*|autoriz\\w*|suscripcion|publicidad|nunca|jamas|nada|ningun|ninguna|ninguno|tampoco|sin|baja|borrar|borre|borren|eliminar|elimine|eliminen|quitar|cancelar|dejar|deje|dejen|basta|rechazar',
  'rechazamos|declinar|molestar|privacidad|persona equivocada|fuera de la oficina|ausente',
].join('|')}) `);

// Words that tell English, German and Spanish from their neighbours. The lists above say nothing about any other language.
const familiar = / (the|it|be|are|not|you|your|our|could|can|would|please|yes|this|that|with|and|what|when|where|how|great|sounds|ich|wir|sie|und|ist|bitte|danke|konnen|haben|wann|wie|uns|ihnen|ihr|fur|es|el|los|cuanto|cuesta|gracias|puede|pueden|podemos|hola|cuando|donde|quiero|queremos|muy|estoy|estamos|tienen|ustedes|buenos|buenas) /;

// The opt-out line every company email ends with comes back in the quoted part of an ordinary answer.
const optOutLine = /^unsubscribe:\s*<?https?:\/\/\S+$/i;

/** The letter could be a refusal, in their words or in the text around them, or is in a language
 * these lists do not cover. Whoever read it has to say. */
export function mayRefuse(subject:string, body:string, sent:readonly string[] = []) {
  const ours = ourLines(sent);
  return !familiar.test(words(ownText(body,ours))) || refusal.test(words([topic(subject),...body.split('\n').map(line=>line.replace(/^[\s>]+/,'').trimEnd())]
    .filter(line=>!optOutLine.test(line) && !ours.has(words(line).trim())).join('\n')));
}
