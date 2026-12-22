// "spa" stays out: it is a business as often as a legal form.
const legalForms = new Set(('inc incorporated llc llp lp ltd limited plc corp corporation co company '
  + 'gmbh ag kg ohg gbr ug ev bv nv sa sas sarl srl sl ab as aps oy pty pte').split(' '));

export const foldedText = (value:string) => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');

/** What is left of a name without its spelling: case, accents, punctuation, spacing, a leading "the" and legal forms.
 * An umlaut gives two keys, because people write both "Mueller" and "Muller" for "Müller". */
function nameKeys(name:string) {
  const text = foldedText(name).replace(/&/g,' and ').replace(/['’`.]/g,'');
  const key = (value:string) => {
    const words = value.normalize('NFKD').replace(/\p{M}+/gu,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (words[0]==='the' && words.length>1) words.shift();
    let formal = false;
    while (words.length>1 && (legalForms.has(words.at(-1)!) || (formal && words.at(-1)==='and'))) formal = Boolean(words.pop());
    return words.join('');
  };
  const spelled = text.normalize('NFC').replace(/ß/g,'ss');
  return [...new Set([key(spelled.replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')),key(spelled)])].filter(Boolean);
}

/** One company under two spellings. */
export function sameCompanyName(one:string, other:string) {
  const keys = nameKeys(other);
  return foldedText(one)===foldedText(other) || nameKeys(one).some(key=>keys.includes(key));
}

function distance(one:string, other:string) {
  let row = Array.from({length:other.length+1},(_,index)=>index);
  for (let i = 1; i<=one.length; i++) {
    const next = [i];
    for (let j = 1; j<=other.length; j++) next.push(Math.min(next[j-1]!+1,row[j]!+1,row[j-1]!+(one[i-1]===other[j-1] ? 0 : 1)));
    row = next;
  }
  return row[other.length]!;
}

/** Close enough to ask about, never enough to join: one name begins with the other, or they differ by a slip. */
export function similarCompanyName(one:string, other:string) {
  return nameKeys(one).some(a=>nameKeys(other).some(b=>{
    const [short,long] = a.length<=b.length ? [a,b] : [b,a];
    return (short.length>=4 && long.startsWith(short)) || (short.length>=5 && distance(short,long)<=(short.length>=9 ? 2 : 1));
  }));
}
