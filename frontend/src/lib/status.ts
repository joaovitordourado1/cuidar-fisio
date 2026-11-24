import type { StatusSessao } from '../types/agenda';

export const ROTULOS_STATUS: Record<StatusSessao, string> = {
  CONFIRMED: 'Confirmado',
  COMPLETED: 'Realizado',
  MISSED: 'Faltou',
  CANCELLED: 'Desmarcado',
};

export const CLASSES_STATUS: Record<StatusSessao, string> = {
  CONFIRMED: 'confirmado',
  COMPLETED: 'realizado',
  MISSED: 'faltou',
  CANCELLED: 'desmarcado',
};

export const ORDEM_STATUS: StatusSessao[] = ['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED'];
