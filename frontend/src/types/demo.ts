export interface DemoPatient {
  id: string;
  name: string;
  birth: string;
  cpf: string;
  phone: string;
  responsible: string;
  address: string;
  plan: 'Particular' | 'Convênio';
  used: number;
  total: number;
  paid: boolean;
}

export interface DemoAssessment {
  type?: 'MOTOR' | 'RESPIRATORY';
  specific1?: string;
  specific2?: string;
  date: string;
  prem: string;
  conv: string;
  complaint: string;
  history: string;
  goals: string;
  notes: string;
}

export interface DemoEvolution {
  id: string;
  pid: string;
  date: string;
  text: string;
  professional: string;
  eventId?: string | null;
}

export interface DemoEntry {
  id: string;
  date: string;
  pid?: string;
  description: string;
  kind:
    | 'Particular / clínica'
    | 'Particular / domicílio'
    | 'Clínica / convênio'
    | 'Repasse da clínica';
  method: 'Pix' | 'Dinheiro' | 'Cartão' | 'Repasse da clínica';
  value: number;
  status: 'Previsto' | 'Pendente' | 'Recebido';
  professional: string;
}
