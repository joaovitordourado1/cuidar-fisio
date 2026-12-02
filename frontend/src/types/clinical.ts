export type PatientInput = {
  name: string; birthDate: string; cpf: string; phone: string; address: string; guardian: string | null;
};
export type ClinicalPatient = Omit<PatientInput, 'birthDate' | 'cpf' | 'phone' | 'address'> & {
  id: string; birthDate: string | null; cpf: string | null; phone: string | null; address: string | null;
};
type Author = { id: string; name: string };
export type AssessmentInput = {
  type: 'MOTOR' | 'RESPIRATORY'; assessmentDate: string; complaint: string; history?: string; goals?: string;
  specific: { movement?: string; balance?: string; pattern?: string; effort?: string };
};
export type ClinicalAssessment = AssessmentInput & { id: string; author: Author; createdAt: string };
export type EvolutionInput = { sessionId: string; evolutionDate: string; notes: string };
export type ClinicalEvolution = EvolutionInput & { id: string; author: Author; createdAt: string; session: Omit<EvolutionSession, 'status'> & { status: 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED' } };
export type EvolutionSession = { id: string; startsAt: string; endsAt: string; timeZone: string; status: 'COMPLETED'; professional: Author };
