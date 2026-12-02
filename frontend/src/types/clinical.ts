export type PatientInput = {
  name: string; birthDate: string; cpf: string; phone: string; address: string; guardian: string | null;
};
export type ClinicalPatient = Omit<PatientInput, 'birthDate' | 'cpf' | 'phone' | 'address'> & {
  id: string; birthDate: string | null; cpf: string | null; phone: string | null; address: string | null;
};
type Author = { id: string; name: string };
export type AssessmentSpecific = { movement?: string; balance?: string; pattern?: string; effort?: string };
export type AssessmentInput = {
  type: 'MOTOR' | 'RESPIRATORY'; assessmentDate: string; complaint: string; history?: string; goals?: string;
  specific: AssessmentSpecific;
};
export type AssessmentRevision = {
  id: string;
  version: number;
  assessmentDate: string;
  complaint: string;
  history: string | null;
  goals: string | null;
  specific: AssessmentSpecific;
  reason: string | null;
  author: Author;
  createdAt: string;
};
export type ClinicalAssessment = AssessmentInput & {
  id: string;
  author: Author;
  createdAt: string;
  version?: number;
  revisions?: AssessmentRevision[];
};
export type AssessmentAmendmentInput = {
  expectedVersion: number;
  reason: string;
  assessmentDate: string;
  complaint: string;
  history?: string;
  goals?: string;
  specific: AssessmentSpecific;
};
export type EvolutionInput = { sessionId: string; evolutionDate: string; notes: string };
export type EvolutionRevision = {
  id: string;
  version: number;
  evolutionDate: string;
  notes: string;
  reason: string | null;
  author: Author;
  createdAt: string;
};
export type ClinicalEvolution = EvolutionInput & {
  id: string;
  author: Author;
  createdAt: string;
  version?: number;
  revisions?: EvolutionRevision[];
  session: Omit<EvolutionSession, 'status'> & { status: 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED' };
};
export type EvolutionAmendmentInput = {
  expectedVersion: number;
  reason: string;
  evolutionDate: string;
  notes: string;
};
export type EvolutionSession = { id: string; startsAt: string; endsAt: string; timeZone: string; status: 'COMPLETED'; professional: Author };
