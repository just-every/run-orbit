export const stepLabels = {
  email: 'Email',
  wait: 'Wait',
  call: 'Call task',
  meeting: 'Meeting',
  linkedin: 'Manual LinkedIn',
} as const;

export const sequenceLimits = { name: 120, steps: 25, subject: 300, body: 4000, instructions: 2000, delay: 365 } as const;

export type StepKind = keyof typeof stepLabels;
export type SequenceStep = { delayBusinessDays: number } & (
  | { kind: 'email'; subject: string; body: string }
  | { kind: 'wait' }
  | { kind: 'call' | 'meeting' | 'linkedin'; instructions: string }
);
export type SequenceVisibility = 'private' | 'workspace';

export interface SequenceInput {
  name: string;
  visibility: SequenceVisibility;
  steps: SequenceStep[];
}

export interface SequenceSummary {
  id: string;
  name: string;
  visibility: SequenceVisibility;
  revision: number;
  owned: boolean;
}

export interface SavedSequence extends SequenceInput, SequenceSummary {}

export interface SequenceDetail {
  current: SavedSequence;
  revisions: number[];
}
