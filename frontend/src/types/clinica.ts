export type DadosPaciente = {
  name: string; birthDate: string; cpf: string; phone: string; address: string; guardian: string | null;
};
export type PacienteClinico = Omit<DadosPaciente, 'birthDate' | 'cpf' | 'phone' | 'address'> & {
  id: string; birthDate: string | null; cpf: string | null; phone: string | null; address: string | null;
};
type Autor = { id: string; name: string };
export type DadosAvaliacao = {
  type: 'MOTOR' | 'RESPIRATORY'; assessmentDate: string; complaint: string; history?: string; goals?: string;
  specific: { movement?: string; balance?: string; pattern?: string; effort?: string };
};
export type AvaliacaoClinica = DadosAvaliacao & { id: string; author: Autor; createdAt: string };
export type DadosEvolucao = { sessionId: string; evolutionDate: string; notes: string };
export type EvolucaoClinica = DadosEvolucao & { id: string; author: Autor; createdAt: string };
export type SessaoEvolucao = { id: string; startsAt: string; timeZone: string };
