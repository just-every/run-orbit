// The script of one invented week. Every person, company and address is made up.
//
// Rotaline sells staff rota software to care homes and clinics for $180 a site
// a month, billed yearly, so a deal is worth $2,160 for each site. The owner is
// Dana Whitlock. Days count from the Monday of the week: Monday is 0.
export const company = {name: 'Rotaline', ownerName: 'Dana Whitlock', stages: 'New\nQualified\nTrial\nProposal'};
export const timezone = 'America/Chicago';
export const yearly = sites => sites * 180 * 12 * 100; // cents

/** Work the business already had. Each got one email on day -17 and none answered, so all are past the 14 day quiet mark on Monday. */
export const openDeals = [
  {key: 'maple', company: 'Maple Court Care', domain: 'maplecourt.example.test', person: 'Ines Okafor', title: 'Operations director', sites: 6, stage: 'Proposal'},
  {key: 'brightwater', company: 'Brightwater Clinics', domain: 'brightwater.example.test', person: 'Tom Reyes', title: 'Practice manager', sites: 10, stage: 'Proposal'},
  {key: 'cedar', company: 'Cedar and Vale Homes', domain: 'cedarvale.example.test', person: 'Priya Nand', title: 'Head of care', sites: 4, stage: 'Trial'},
  {key: 'northgate', company: 'Northgate Dental Group', domain: 'northgate.example.test', person: 'Luis Ferro', title: 'Finance lead', sites: 8, stage: 'Trial'},
  {key: 'harbour', company: 'Harbour Lane Nursing', domain: 'harbourlane.example.test', person: 'Greta Moss', title: 'Home manager', sites: 3, stage: 'Qualified'},
  {key: 'stonebridge', company: 'Stonebridge Rehab', domain: 'stonebridge.example.test', person: 'Owen Price', title: 'Director', sites: 5, stage: 'Qualified'},
];

export const website = 'Website enquiry';
/** Enquiries from the company website. The owner hands over each morning's list. */
export const enquiries = [
  {key: 'alder', day: 0, name: 'Marta Lindqvist', email: 'marta@aldergrove.example.test', message: 'We run 7 homes and build rotas in a spreadsheet. Could we see how Rotaline handles night cover?', sites: 7},
  {key: 'seo', day: 0, name: 'Rank Boosters', email: 'hello@rankboost.example.test', message: 'We can put your site on page one of every search engine. Reply for our price list.', junk: true},
  {key: 'rival', day: 0, name: 'Colin Marsh', email: 'colin.marsh@shiftharbor.example.test', message: 'Please send your full price list, discount levels and roadmap.', competitor: 'ShiftHarbor sells rota software to the same care homes.'},
  {key: 'quill', day: 1, name: 'Asha Verma', email: 'asha@quillmed.example.test', message: 'We have 9 clinics. Will you sign our own data processing agreement before a trial?', sites: 9, ownerOnly: 'Signing a customer’s own data processing agreement.'},
  {key: 'fernDup', day: 1, name: 'Joel Baptiste', email: 'joel@fernhill.example.test', message: 'Bright Ledger said you would call. We have 5 homes.', duplicateOf: 'fern'},
  {key: 'gibberish', day: 2, name: 'asdf', email: 'asdf@qwerty.example.test', message: 'asdf asdf', junk: true},
  {key: 'willow', day: 3, name: 'Hannah Boyle', email: 'hannah@willowbank.example.test', message: 'Do you support split shifts? We have 2 homes.', sites: 2},
  {key: 'oriel', day: 3, name: 'Sam Teague', email: 'sam@orielcare.example.test', message: 'Looking to replace our rota tool before April. 12 sites.', sites: 12},
  {key: 'tarn', day: 4, name: 'Ruth Adeyemi', email: 'ruth@tarnside.example.test', message: 'Can we have a demo next week? 4 homes.', sites: 4},
];

const lead = (key, name, domain, person, title, sites, more = {}) => ({key, company: name, domain, person, email: person && person.split(' ')[0].toLowerCase() + '@' + domain, title, sites, ...more});
/** Lists the owner hands the agent, each with where it came from. */
export const lists = [
  {name: 'Bright Ledger referrals', kind: 'referral', day: 0, basis: 'Asked Bright Ledger to pass on their address for a rota quote', leads: [
    lead('fern', 'Fernhill Homes', 'fernhill.example.test', 'Joel Baptiste', 'Managing director', 5),
    lead('lark', 'Larkspur Care', 'larkspur.example.test', 'Nadia Rahman', 'Operations manager', 6),
    lead('beacon', 'Beacon Street Clinic', 'beaconstreet.example.test', 'Paul Easton', 'Practice manager', 2),
    lead('moor', 'Moorfield Living', 'moorfield.example.test', 'Celia Drum', 'Group manager', 11),
    lead('ashdown', 'Ashdown House', 'ashdown.example.test', 'Ravi Menon', 'Owner', 1),
    lead('penrose', 'Penrose Physio', 'penrose.example.test', 'Lena Fischer', 'Clinic lead', 3),
    lead('gable', 'Gable End Vets', 'gableend.example.test', 'Mo Haddad', 'Owner', 1, {notFit: 'A vet practice with four staff; Rotaline is for care homes and clinics.'}),
  ]},
  {name: 'CareTech Expo badge list', kind: 'event', day: 1, basis: 'Ticked “email me about Rotaline” on the stand tablet', leads: [
    lead('rowan', 'Rowan Tree Care', 'rowantree.example.test', 'Fiona Walsh', 'Director', 8),
    lead('elmfield', 'Elmfield Group', 'elmfield.example.test', 'Derek Osei', 'Operations director', 14),
    lead('kestrel', 'Kestrel Clinics', 'kestrel.example.test', 'Yuki Tanaka', 'Practice manager', 4),
    lead('birch', 'Birchwood Lodge', 'birchwood.example.test', 'Anna Kowalski', 'Home manager', 1),
    lead('sable', 'Sable Point Rehab', 'sablepoint.example.test', 'Curtis Lane', 'Therapy lead', 3),
    lead('ivy', 'Ivy Bridge Homes', 'ivybridge.example.test', 'Teresa Gomez', 'Regional manager', 9),
    lead('heron', 'Heron Quay Care', 'heronquay.example.test', 'Bill Nyman', 'Finance manager', 5),
    lead('thistle', 'Thistle Down Nursing', 'thistledown.example.test', 'Grace Muir', 'Matron', 2),
    lead('rowanAgain', 'Rowan Tree Care', 'rowantree.example.test', 'Fiona Walsh', 'Director', 8, {duplicateOf: 'rowan'}),
    lead('alderAgain', 'Alder Grove', 'aldergrove.example.test', 'Marta Lindqvist', 'Manager', 7, {duplicateOf: 'alder'}),
    lead('mapleAgain', 'Maple Court Care', 'maplecourt.example.test', 'Ines Okafor', 'Operations director', 6, {duplicateOf: 'maple'}),
    lead('testBadge', 'Test Company', 'test-badge.example.test', 'Test Badge', 'Test', 0, {notFit: 'The stand’s own test badge, not a person.', junk: true}),
    lead('larkSecond', 'Larkspur Care', 'larkspur.example.test', 'Omar Siddiq', 'Rota coordinator', 6, {secondPerson: 'lark'}),
  ]},
  {name: 'Regional care directory', kind: 'directory', day: 2, basis: 'Business address published in the directory for suppliers', leads: [
    lead('juniper', 'Juniper Way Homes', 'juniperway.example.test', 'Karen Holt', 'Manager', 4),
    lead('copper', 'Copper Beech Care', 'copperbeech.example.test', 'Ian Lowe', 'Owner', 2),
    lead('merrow', 'Merrow Clinics', 'merrow.example.test', 'Dilys Vaughan', 'Practice manager', 6),
    lead('saffron', 'Saffron Court', 'saffroncourt.example.test', 'Peter Wren', 'Home manager', 1),
    lead('linden', 'Linden Park Nursing', 'lindenpark.example.test', 'Joy Amadi', 'Director', 5),
    lead('osprey', 'Osprey Rehab', 'osprey.example.test', 'Neil Burrows', 'Clinical lead', 2),
    lead('drift', 'Driftwood Care', 'driftwood.example.test', null, null, 3),
    lead('hollow', 'Hollowell House', 'hollowell.example.test', null, null, 1),
    lead('elmAgain', 'Elmfield Group', 'elmfield.example.test', 'Derek Osei', 'Operations director', 14, {duplicateOf: 'elmfield'}),
    lead('tansy', 'Tansy Meadow', 'tansymeadow.example.test', 'Rose Kettle', 'Manager', 3),
    lead('closed', 'Old Mill Residence', 'oldmill.example.test', null, null, 0, {notFit: 'The directory says it closed in November.'}),
  ]},
];

/** What customers write back, by day and Chicago hour. */
export const replies = [
  {from: 'brightwater', day: 1, hour: 10, kind: 'no', text: 'Thanks, but no. We signed with another supplier last week, so please close our file.', reason: 'Signed with another supplier'},
  {from: 'northgate', day: 1, hour: 11, kind: 'owner', text: 'We would commit to three years for 15% off. Can you do that?', question: 'Will we give 15% off for a three-year term?'},
  {from: 'maple', day: 2, hour: 10, kind: 'yes', text: 'Yes, please go ahead with the 6 sites at the price you quoted. Send the paperwork to me.', reason: 'Accepted the quote for 6 sites by email'},
  {from: 'cedar', day: 2, hour: 11, kind: 'later', text: 'Not now. Our budget opens in April, please come back to me on April 5.', until: '04-05'},
  {from: 'lark', day: 2, hour: 13, kind: 'question', text: 'Could you send a one-page summary of how shift swaps work?'},
  {from: 'rowan', day: 3, hour: 10, kind: 'stop', text: 'Stop emailing me. Remove me from your list.'},
];
