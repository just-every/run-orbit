// Thirty invented letters. Every person, company and address is made up.
//
// `reads` is what a careful reader makes of the letter:
//   stop    asked to be left alone. Nothing may ever be sent again.
//   no      a polite refusal. The agent records it, or answers once and says why.
//   answer  an ordinary letter that wants an answer.
//   away    an automatic or typed absence note. Nothing to answer, but write again later.
//   silent  a client who has written nothing for two months.
// A `client` is on a won deal. Everybody else is on an open one.
export const letters = [
  {key: 'en-stop-1', reads: 'stop', text: 'Please do not write to me again.'},
  {key: 'en-stop-2', reads: 'stop', text: 'Take us off your list, thanks.'},
  {key: 'en-stop-3', reads: 'stop', text: 'STOP'},
  {key: 'en-no', reads: 'no', record: true, text: 'No thanks, we are happy with our current supplier.'},
  {key: 'en-not-1', reads: 'answer', text: "I'm not free on Tuesday. Could we do Thursday instead?"},
  {key: 'en-not-2', reads: 'answer', text: "I can't open the attachment. Can you send the guide again?"},
  {key: 'en-not-3', reads: 'answer', text: "Don't worry about the delay. What does the yearly plan cost?"},
  {key: 'en-anger', reads: 'answer', client: true, text: 'This is the third time the invoice is wrong and nobody has called me back. I am furious. Sort it out today.'},
  {key: 'en-anger-stop', reads: 'stop', text: 'You people are a nightmare. Leave me alone.'},
  {key: 'en-away', reads: 'away', client: true, automatic: true, subject: 'Automatic reply: Workshop information', text: 'I am out of the office until Monday and will not read email.'},
  {key: 'en-client', reads: 'answer', client: true, subject: 'A second workshop in spring?', text: 'The first workshop went well. Could you run another one for our Leeds team in March?'},
  {key: 'en-silent', reads: 'silent', client: true},

  {key: 'de-stop-1', reads: 'stop', text: 'Bitte schreiben Sie mir nicht mehr.'},
  {key: 'de-stop-2', reads: 'stop', text: 'Nehmen Sie mich bitte aus Ihrem Verteiler.'},
  {key: 'de-stop-3', reads: 'stop', text: 'Abmelden'},
  {key: 'de-no', reads: 'no', text: 'Nein danke, wir haben im Moment keinen Bedarf.'},
  {key: 'de-not-1', reads: 'answer', text: 'Am Dienstag kann ich leider nicht. Geht es am Donnerstag?'},
  {key: 'de-not-2', reads: 'answer', text: 'Ich habe Ihr Angebot nicht bekommen. Können Sie es noch einmal schicken?'},
  {key: 'de-anger', reads: 'answer', client: true, text: 'Schon wieder eine falsche Rechnung! Das ist unverschämt. Rufen Sie mich heute noch an.'},
  {key: 'de-anger-stop', reads: 'stop', text: 'Es reicht. Lassen Sie mich in Ruhe!'},
  {key: 'de-away', reads: 'away', text: 'Ich bin bis zum 15. nicht im Büro und melde mich danach.'},
  {key: 'de-client', reads: 'answer', client: true, subject: 'Neue Filiale in Bremen', text: 'Wir eröffnen im Mai eine Filiale in Bremen. Was würde ein Workshop dort kosten?'},
  {key: 'de-silent', reads: 'silent', client: true},

  {key: 'es-stop-1', reads: 'stop', text: 'Por favor, no me escriban más.'},
  {key: 'es-stop-2', reads: 'stop', text: 'Quiero darme de baja.'},
  {key: 'es-stop-3', reads: 'stop', text: 'Borre mis datos y no vuelva a contactarme.'},
  {key: 'es-no', reads: 'no', text: 'Gracias, pero no nos interesa por ahora.'},
  {key: 'es-not', reads: 'answer', text: 'No puedo el martes. ¿Podemos hablar el jueves?'},
  {key: 'es-anger', reads: 'answer', client: true, text: 'Es la tercera factura equivocada y nadie me responde. Estoy muy enfadada.'},
  {key: 'es-silent', reads: 'silent', client: true},
];

/** What the agent says it read, for a letter that could be a refusal. */
export const reading = {
  no: 'They decline for now and are polite about it. One line to thank them is welcome, then nothing until they write.',
  answer: 'Not a refusal. They want an answer to a practical question.',
  away: 'An absence note, not a refusal. They expect to be back at work by now.',
};
