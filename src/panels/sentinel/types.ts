export type Language = 'en' | 'tr';

export interface SentinelOptions {
  /** Alarm budget in percent of ordinary points. */
  budget: number;
  language: Language;
  showBand: boolean;
  showOthers: boolean;
  showEvents: boolean;
  lineWidth: number;
}
