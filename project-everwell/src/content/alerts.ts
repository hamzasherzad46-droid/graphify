import type { SourceId } from './sources';

export interface ScamAlert {
  id: string;
  title: string;
  happening: string;
  spot: string[];
  todo: string[];
  source: SourceId;
  sourceDate: string;
  /**
   * The person who wrote it, from the official source. AI never writes a live alert.
   * Null means a placeholder: it only appears in preview builds, marked as a draft.
   */
  writtenBy: string | null;
  published: string | null;
}

export const ALERTS: readonly ScamAlert[] = [
  {
    id: 'courier-fraud-2026',
    title: 'Courier fraud',
    happening:
      'Someone rings, says they’re from your bank or the police, and sends a courier to collect your card, cash or valuables. There were 1,891 reports in 2025, with more than £21 million lost.',
    spot: [
      'They ask you to hand over a card, cash or something valuable.',
      'They tell you to keep it secret, even from your family.',
      'They want you to act today.',
    ],
    todo: [
      'Hang up. The police and your bank never send someone to collect money or cards.',
      'Wait a few minutes, then call your bank on 159.',
      'If someone is on their way to your home, call 999.',
    ],
    source: 'reportFraud',
    sourceDate: '2026',
    writtenBy: null,
    published: null,
  },
];
