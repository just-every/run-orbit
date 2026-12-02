import type { FirstRunContent } from '@runeditrun/rer/modules/first-run';
import firstRun from '../../../first-run.json';

interface CompanyProfile extends FirstRunContent {
  name: string;
  timeZone: string;
  currency: string;
  about?: string;
  offers?: { name: string }[];
  email?: string;
  phone?: string;
  address?: string;
  website?: string;
}

// rer validates and normalizes these fields before writing the content.
export const companyProfile = (firstRun as { content?: CompanyProfile }).content;
