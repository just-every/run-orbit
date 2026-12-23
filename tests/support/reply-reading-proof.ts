import assert from 'node:assert/strict';
import {mayRefuse,plainStop} from '../../src/core/features/agent-door/reply-reading';

// Every one of these ends the correspondence, whatever an agent makes of it.
const stops = `
Please do not write to me again.|Please don't contact me.|Don't email me anymore|Never contact us again!|Stop emailing me.|Can you stop emailing me?|No thanks. Can you stop emailing me?
Please stop|STOP|stop it|Unsubscribe|unsubscribe please|Please unsubscribe me.|How do I unsubscribe?|I want to unsubscribe from this|Take us off your list, thanks.|Please take me off your mailing list
Could you please remove me from your list?|Remove me|Please remove my email address from your database.|Delete my data.|Leave me alone.|You people are a nightmare. Leave me alone!|No more emails, please.
I don't want to hear from you.|We do not wish to be contacted.|I do not want any more emails from you|I no longer want to receive your newsletters.|Lose my number.|I withdraw my consent.|Go away.|Please stop sending me these emails.
Stop sending these.|I asked you never to contact me again|You must not contact us again.|Do not contact me unless I contact you.|No, please stop writing to me.|Please don't
 write to me.|Cease all contact.|opt me out|Can you share pricing? Please stop emailing me.|I ask that you do not contact me again.|Please do not email me again, not even on Monday.
Bitte schreiben Sie mir nicht mehr.|Schreiben Sie mir nie wieder!|Bitte kontaktieren Sie uns nicht mehr.|Bitte kontaktieren Sie mich nicht.|Nehmen Sie mich bitte aus Ihrem Verteiler.|Können Sie mich aus dem Verteiler nehmen?
Abmelden|Bitte abmelden|Lassen Sie mich in Ruhe!|Es reicht. Lassen Sie uns bitte endlich in Ruhe.|Bitte keine weiteren E-Mails.|Keine Mails mehr!|Ich möchte keine E-Mails von Ihnen.|Wir wünschen keinen weiteren Kontakt.
Löschen Sie meine Daten.|Bitte löschen Sie unsere E-Mail-Adresse.|Hören Sie auf, mir zu schreiben.|Wir möchten nicht mehr kontaktiert werden.|Melden Sie sich bitte nicht mehr.|Ich möchte mich vom Newsletter abmelden.
Ich widerspreche der Nutzung meiner Daten zu Werbezwecken.|Streichen Sie mich von der Liste.|Senden Sie mir keine Werbung mehr.|Unterlassen Sie das.|Ich will nichts mehr von Ihnen hören.|Schreib mir nicht mehr
Por favor, no me escriban más.|No me escriba más.|No nos contacten.|No vuelva a contactarme.|Borre mis datos y no vuelva a contactarme.|Quiero darme de baja.|Baja|BAJA por favor|Denme de baja, por favor.|Déjenme en paz.
Dejen de escribirme.|Dejen de enviarme correos.|No quiero recibir más correos.|No quiero saber más de ustedes.|Quítenme de su lista.|Elimine mis datos.|No me manden más mensajes.|No más correos.|No queremos que nos escriban.|Nunca me vuelvan a escribir.
We're not interested, please don't follow up again.|Not interested. Remove.|Remove from list|I never signed up for this, stop.|Stop this now or I will report you.|Please do not send me any further emails.|We would prefer not to be contacted again.
This is spam, stop it.|I have asked twice now to be taken off your list.|Please ensure I am not contacted again.|Do not send anything else.|You have been asked to stop. Please respect that.|We do not want to be on your list.|Kindly stop.|I would like you to delete all my data.
Bitte sehen Sie von weiteren E-Mails ab.|Ich möchte aus dem Verteiler genommen werden.|Bitte streichen Sie meine Mailadresse aus Ihrer Datei.|Verschonen Sie mich mit Ihren Mails.|Stellen Sie die Zusendung von E-Mails sofort ein.|Ich verbitte mir weitere E-Mails.
Ich habe Sie schon einmal gebeten, mir nicht mehr zu schreiben.|Löscht meine Mailadresse|Quiero que me borren de su lista|No deseo recibir más información|Solicito la baja de mi correo|Retírenme de su lista de correos.|Quiero dejar de recibir sus correos.|Por favor no insistan.
`.split(/\||\n(?! )/).map(text=>text.trim()).filter(Boolean);

// Ordinary letters. None may close the door; the marked ones ask the reader to say what they read.
const letters = {
  asks:`I'm not free on Tuesday. Could we do Thursday instead?|No thanks, we are happy with our current supplier.|I can't open the attachment.|Don't worry about the delay.|We don't need the annual plan, monthly is fine.
Please don't email me until January.|Please don't stop writing, the tips help.|Did you delete our data by mistake? It is not there.|Why did you not contact me on Monday?|Please do not send the invoice before Friday.|I did not hear from you.
We don't want to receive the goods before May.|Please remove us from the March workshop, not the April one.|Could you stop sending the old version and not mix them?|The error won't go away.|Not interested right now.|Don't bother sending the brochure, I have it.|Please stop by our office on Monday.|Please take this off the quote.
Please don't send these letters to our old office, send them to Leeds.|Please stop using the old template and send me the new one.|No need to apologise, please follow up next week.|I will not be contacted by phone, email is best.
Bitte nicht mehr an die alte Adresse schicken, sondern an die neue.|No quiero que me llamen, escríbanme por correo.|Ne m'écrivez plus.|Per favore non scrivetemi più.|Niet meer mailen aub.|Consider this my formal request to be forgotten.|Me tienen harto con tanto correo.
Am Dienstag kann ich leider nicht.|Nein danke, wir haben im Moment keinen Bedarf.|Ich habe keine E-Mail bekommen.|Ich habe Ihr Angebot nicht bekommen.|Bitte mich nicht falsch verstehen.|Ich bekomme keine Mails mehr von Ihnen, was ist los?|Bitte schreiben Sie mir erst im Januar, nicht jetzt.
Ich melde mich nicht mehr vor Montag.|Ich konnte Ihnen nicht mehr rechtzeitig schreiben.|Ich möchte zwei Stühle abbestellen.|Bitte schreiben Sie mir bis Januar nicht mehr.|Wir brauchen keine weiteren Angebote.
No puedo el martes.|Gracias, pero no nos interesa por ahora.|No me enviaron la factura.|No me escriban hasta enero.|No dejen de escribirme.|No quiero recibir la factura en papel.|Quiero dar de baja el contrato de luz, ¿me ayudan?`,
  plain:`Could you send the workshop guide?|Let me be clear: we love it.|Let us be the judge.|Can you take us from Berlin to Hamburg?|We lose our data every month.|This is the third wrong invoice. I am furious.
Gracias por la información.|¿Cuánto cuesta?|Wir melden uns morgen ab 10 Uhr.|Können Sie die Teilnehmer von der Liste schicken?|Es la tercera factura equivocada.`,
};
const lines = (text:string) => text.split(/\||\n/).map(item=>item.trim()).filter(Boolean);

/** A plain stop is always a stop, an ordinary letter never is, and quoted mail is not the customer speaking. */
export function proveReplyReading() {
  assert.deepEqual(stops.filter(text=>!plainStop('Re: Your enquiry',text)),[]);
  for (const subject of ['STOP','Re: unsubscribe','Bitte abmelden','Baja']) assert.ok(plainStop(subject,'Sent from my phone'),subject);

  // An ordinary letter is never a stop, and a possible refusal is asked about.
  const all = [...lines(letters.asks),...lines(letters.plain)];
  assert.deepEqual(all.filter(text=>plainStop('Re: Your enquiry',text)),[]);
  assert.deepEqual(lines(letters.asks).filter(text=>!mayRefuse('Re: Your enquiry',text)),[]);
  assert.deepEqual(lines(letters.plain).filter(text=>mayRefuse('Re: Your enquiry',text)),[]);

  // Mail quoted from us is not the customer speaking.
  const ours = 'You can stop these emails at any time.\nPlease unsubscribe me is all you need to write.';
  for (const quoted of [`Thursday works.\n\nOn Monday we wrote:\n> ${ours.replace('\n','\n> ')}`,`Thursday works.\n\n${ours}`,
    'Thursday works.\n\nVon: Seller\nGesendet: Montag\nAn: Reader\n\nBitte schreiben Sie mir nicht mehr.'])
    assert.equal(plainStop('Re: Emails',quoted,['Emails',ours]),false,quoted);
  assert.ok(plainStop('Re: Emails',`> ${ours}\n\nPlease stop emailing me.`,['Emails',ours]));
  // A yes above our quoted email is a yes, whatever opt-out link that email ended with.
  for (const quote of ['> ','']) assert.equal(mayRefuse('Re: Emails',`Yes, that is fine for us.\r\n\r\nOn Monday Seller wrote:\r\n${quote}Hello\r\n${quote}Unsubscribe: https://mail.example.test/u/1`,['Emails','Hello']),false);
  // What only the quoted part says is still shown to whoever reads the letter.
  assert.ok(mayRefuse('Re: Emails','Thursday works.\n> Please stop emailing me.'));
}
