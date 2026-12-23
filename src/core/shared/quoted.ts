/** Words from outside inside a sentence of Orbit's own: short, on one line, in quotation marks they cannot close. */
export const quoted=(text:string)=>`“${text.replace(/[\s“”„"]+/g,' ').trim().slice(0,80)}”`;
