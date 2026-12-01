export const batchLimit = 100;
export const stepLimit = 5;
export const subjectLimit = 998;
export const bodyLimit = 12000;

export interface EmailStep {
  subject: string;
  body: string;
}
export interface SequenceInput {
  name: string;
  steps: EmailStep[];
}
export interface SequenceVersion extends SequenceInput {
  id: string;
  version: number;
}
export interface SequenceChoice {
  id: string;
  version: number;
  name: string;
}
export interface ReviewedEmail extends EmailStep {
  step: number;
  to: string;
  optOut: boolean;
}
export interface ApprovedEmail extends ReviewedEmail {
  hash: string;
}
export interface Recipient<Message extends ReviewedEmail = ReviewedEmail> {
  contactId: string;
  name: string;
  messages: Message[];
}
export interface Exclusion {
  contactId: string;
  name: string;
  reason: string;
}
export interface Review {
  id: string;
  hash: string;
  sequence: SequenceChoice;
  recipients: Recipient[];
  excluded: Exclusion[];
}
export interface ApprovalSummary {
  id: string;
  sequence: SequenceChoice;
  approvedAt: string;
}
export interface Approval extends ApprovalSummary {
  recipients: Recipient<ApprovedEmail>[];
}
export interface ReviewInput {
  sequenceId: string;
  version: number;
  contactIds: string[];
}
export interface ApprovalInput extends ReviewInput {
  id: string;
  reviewHash: string;
  removed: string[];
  edits: (EmailStep & {contactId: string; step: number})[];
}
