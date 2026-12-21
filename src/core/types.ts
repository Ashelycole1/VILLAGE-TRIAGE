// Shared domain types. Pure data — safe to import from client, server and tests.

export type TriageLevel = 'RED' | 'YELLOW' | 'GREEN';
export type RdtOutcome = 'POSITIVE' | 'NEGATIVE' | 'INVALID' | 'UNTESTED';
export type CoughType = 'NONE' | 'DRY' | 'WET';
export type Sex = 'M' | 'F' | 'U';

/** Canonical danger / alert signs. Each maps to a short SMS code in smsCodec. */
export const DANGER_SIGNS = [
  'UNCONSCIOUS',
  'CONVULSIONS',
  'UNABLE_TO_DRINK',
  'LETHARGY',
  'CHEST_INDRAWING',
  'FAST_BREATHING',
  'PERSISTENT_VOMITING',
  'WEIGHT_LOSS',
  'BLOOD_SPUTUM',
  'WHEEZE',
  'DEHYDRATION',
] as const;
export type DangerSign = (typeof DANGER_SIGNS)[number];

export const DANGER_SIGN_LABELS: Record<DangerSign, string> = {
  UNCONSCIOUS: 'Unconscious',
  CONVULSIONS: 'Convulsions',
  UNABLE_TO_DRINK: 'Unable to drink / breastfeed',
  LETHARGY: 'Lethargic',
  CHEST_INDRAWING: 'Chest indrawing',
  FAST_BREATHING: 'Fast breathing',
  PERSISTENT_VOMITING: 'Vomits everything',
  WEIGHT_LOSS: 'Weight loss',
  BLOOD_SPUTUM: 'Blood in sputum',
  WHEEZE: 'Wheeze',
  DEHYDRATION: 'Dehydration signs',
};

export interface SymptomSnapshot {
  patientLabel: string;
  ageYears?: number;
  sex?: Sex;
  temperatureC?: number;
  feverDays?: number;
  coughType?: CoughType;
  coughDays?: number;
  respiratoryRate?: number;
  spo2?: number;
  dangerSigns: DangerSign[];
  rawVoiceNote: string;
  source: 'WHISPER_TINY' | 'MANUAL';
}

export interface GeminiRdtVerification {
  agreement: 'AGREE' | 'UNCERTAIN' | 'DISAGREE';
  observedOutcome?: RdtOutcome;
  observedBands: string;
  imageQuality?: string;
  note: string;
  model?: string;
}

export interface RdtResult {
  outcome: RdtOutcome;
  controlPeakScore: number;
  testPeakScore: number;
  confidence: number;
  qualityOk: boolean;
  qualityWarnings: string[];
  faintTestLine?: boolean;
  annotatedCropDataUrl?: string;
  geminiVerification?: GeminiRdtVerification;
}

export interface CoughAnalysis {
  coughEvents: number;
  meanBurstMs: number;
  wetProbability: number; // 0..1 proxy
  coughType: CoughType;
  durationSec: number;
}

export interface RuleMatch {
  id: string;
  level: TriageLevel;
  label: string;
}

export interface TriageDecision {
  level: TriageLevel;
  matches: RuleMatch[];
  action: string;
  flags: string[]; // SMS danger-flag codes
}

export interface SmsPacket {
  id: string;
  caseId: string;
  payload: string; // <= 160 chars GSM-7
  charCount: number;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  createdAt: string;
  sentAt?: string;
  error?: string;
}

export interface DecodedReferral {
  version: string;
  caseCode: string;
  ageYears?: number;
  sex: Sex;
  temperatureC?: number;
  coughType: CoughType;
  coughDays?: number;
  rdt: RdtOutcome;
  level: TriageLevel;
  flags: string[];
  spo2?: number;
  checksum: string;
  checksumValid: boolean;
}

export interface ReferralEnrichment {
  cleanedTranscript: string;
  structuredSymptoms: {
    symptom: string;
    present: boolean;
    detail?: string;
  }[];
  missedDetails: string[];
  handoffBrief: string;
  patientInstructions: string;
  consistencyWithTriage: string;
  model?: string;
  cached?: boolean;
}

export interface TriageCase {
  id: string; // uuid
  code: string; // 4-hex short id used in SMS
  createdAt: string;
  updatedAt: string;
  symptoms: SymptomSnapshot;
  cough?: CoughAnalysis;
  rdt?: RdtResult;
  rdtImageDataUrl?: string; // original crop for Gemini second opinion
  triage: TriageDecision;
  smsPayload: string;
  enrichment?: ReferralEnrichment;
  geminiStatus: 'PENDING' | 'DONE' | 'ERROR' | 'SKIPPED';
  geminiError?: string;
}

export interface PrescriptionSuggestion {
  medicationOrAction: string;
  descriptionSuggestion: string;
  rationale: string;
  missingChecks: string[];
  clinicianApproved: boolean;
  status?: 'DRAFT' | 'APPROVED' | 'DISMISSED';
}

export interface HospitalConsultation {
  id: string;
  createdAt: string;
  linkedCaseId?: string;
  linkedReferral?: string;
  rawTranscript: string;
  audioWavBase64?: string; // kept locally so an offline encounter can still be sent to Gemini later
  patientLanguage?: string;
  signedOffAt?: string;
  diarizedConversation?: Array<{ speaker: string; text: string }>;
  soapNote?: { subjective: string; objective: string; assessment: string; plan: string };
  possibleDifferentials?: Array<{ condition: string; rationale: string; urgency: string }>;
  suggestedPrescriptions?: PrescriptionSuggestion[];
  safetyFlags?: string[];
  patientSummary?: string;
  patientSummaryTranslated?: string;
  geminiModelUsed?: string;
  geminiCached?: boolean;
  geminiLatencyMs?: number;
  geminiStatus: 'PENDING' | 'DONE' | 'ERROR';
  geminiError?: string;
  disclaimer: string;
}

export const CLINICIAN_DISCLAIMER =
  'AI-generated DRAFT. Possible considerations and draft suggestions only — a licensed clinician must verify allergies, weight-based dosing, pregnancy status and local guidelines before any decision.';
