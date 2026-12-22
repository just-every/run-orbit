import {z} from 'zod';

/** A letter another company tool wrote for a client. Orbit keeps it, drafts it and sends it by its ordinary rules. */
export const letterType='client.letter';

const moment=z.iso.datetime({offset:true}),day=z.union([z.iso.date(),moment]);
// Orbit reads {{…}} as its own merge fields. A letter arrives finished.
const finished=(text:string)=>!text.includes('{{')&&!text.includes('}}');
const unfinished='The letter still has {{…}} in it. Send the finished text.';

export const letterDataSchema=z.object({
  kind:z.enum(['review','report']),
  name:z.string().trim().min(1).max(200),
  text:z.string().max(100000).refine(text=>Boolean(text.trim()),'Send the whole letter as plain text.').refine(finished,unfinished),
  link:z.url({protocol:/^https$/}).max(2000),
  expiresAt:moment.optional(),
  period:z.object({from:day,to:day}).optional(),
}).refine(data=>data.text.includes(data.link),{path:['link'],message:'The letter text must contain its link.'});

/** What a letter needs beyond the shared event format. */
export const letterSchema=z.object({
  subject:z.string().trim().min(1).max(998).refine(finished,unfinished).refine(subject=>!/[\r\n]/.test(subject),'Use one line.'),
  data:letterDataSchema,
});
export type LetterData=z.infer<typeof letterDataSchema>;

export const outcomeRequest=z.object({eventIds:z.array(z.string().min(1).max(128)).min(1).max(50)});
export type LetterState='received'|'held'|'sent'|'answered'|'refused'|'unknown';
