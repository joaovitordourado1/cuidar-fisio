import React from 'react';
import type { SessionStatus } from '../../types/agenda';
import { STATUS_LABELS } from '../../lib/status';

export interface StatusPillProps {
  status?: SessionStatus;
  label?: string;
  tone?: 'default' | 'blue' | 'amber' | 'red';
}

export function StatusPill({ status, label: label, tone: tone }: StatusPillProps) {
  const labelResolved = label ?? (status ? STATUS_LABELS[status] : '');
  const resolvedTone =
    tone ??
    (status === 'CANCELLED'
      ? 'red'
      : status === 'MISSED'
        ? 'amber'
        : status === 'COMPLETED'
          ? 'default'
          : 'blue');
  const className =
    resolvedTone === 'red'
      ? 'pill red'
      : resolvedTone === 'amber'
        ? 'pill amber'
        : resolvedTone === 'blue'
          ? 'pill blue'
          : 'pill';
  return <span className={className}>{labelResolved}</span>;
}
