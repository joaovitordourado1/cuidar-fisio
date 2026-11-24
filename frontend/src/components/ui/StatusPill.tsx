import React from 'react';
import type { SessionStatus } from '../../types/agenda';
import { STATUS_LABELS } from '../../lib/status';

export interface StatusPillProps {
  status?: SessionStatus;
  label?: string;
  tone?: 'default' | 'blue' | 'amber';
}

export function StatusPill({ status, label, tone }: StatusPillProps) {
  const resolvedLabel = label ?? (status ? STATUS_LABELS[status] : '');
  const resolvedTone =
    tone ?? (status === 'MISSED' ? 'amber' : status === 'COMPLETED' ? 'default' : 'blue');
  const className =
    resolvedTone === 'amber' ? 'pill amber' : resolvedTone === 'blue' ? 'pill blue' : 'pill';
  return <span className={className}>{resolvedLabel}</span>;
}
