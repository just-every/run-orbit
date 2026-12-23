/** The shared approval page shows each item as one line of plain text, where a browser folds line breaks and runs of
 * spaces. A letter in ordinary paragraphs is shown line by line under its label. Any other spacing is shown escaped,
 * so the person always reviews exactly what would be sent. */
const folded = /[\r\t\f]| {2}|\n | \n|\n{3}|^\s|\s$/;

export function exactItems(label:string, text:string):string[] {
  if (folded.test(text)) return [`${label} (JSON text): ${JSON.stringify(text).replace(/ {2,}/g, spaces=>'\\u0020'.repeat(spaces.length))}`];
  if (!text.includes('\n')) return [`${label}: ${text}`];
  const paragraphs = text.split('\n\n');
  if (paragraphs.some(paragraph=>paragraph.includes('\n'))) return [`${label}, line by line:`,...paragraphs.flatMap((paragraph,index)=>[...(index ? ['(empty line)'] : []),...paragraph.split('\n')])];
  return [`${label}, with an empty line between paragraphs:`,...paragraphs];
}
