import type { SessionStatus } from '../types/agenda';

export const STATUS_LABELS: Record<SessionStatus, string> = {
  CONFIRMED: 'Confirmado',
  COMPLETED: 'Realizado',
  MISSED: 'Faltou',
  CANCELLED: 'Desmarcado',
};

export const STATUS_CLASSES: Record<SessionStatus, string> = {
  CONFIRMED: 'confirmado',
  COMPLETED: 'realizado',
  MISSED: 'faltou',
  CANCELLED: 'desmarcado',
};

export const STATUS_ORDER: SessionStatus[] = ['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED'];
