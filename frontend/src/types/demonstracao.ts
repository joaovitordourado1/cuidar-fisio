export interface PacienteDemonstrativo {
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

export interface AvaliacaoDemonstrativa {
  date: string;
  prem: string;
  conv: string;
  complaint: string;
  history: string;
  goals: string;
  notes: string;
}

export interface EvolucaoDemonstrativa {
  id: string;
  pid: string;
  date: string;
  text: string;
  professional: string;
  eventId?: string | null;
}

export interface LancamentoDemonstrativo {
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
