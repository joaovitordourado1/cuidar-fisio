import React from 'react';
import type { SessionStatus } from '../../types/agenda';
import { STATUS_CLASSES, STATUS_LABELS, STATUS_ORDER } from '../../lib/status';

export interface StatusQuickSelectorProps {
  value: SessionStatus;
  onChange: (nextStatus: SessionStatus) => void;
  disabled?: boolean;
}

const DOT_CLASSES: Record<SessionStatus, string> = {
  CONFIRMED: 'dot',
  COMPLETED: 'dot green',
  MISSED: 'dot orange',
  CANCELLED: 'dot red',
};

export function StatusQuickSelector({
  value: value,
  onChange: onChange,
  disabled: disabled = false,
}: StatusQuickSelectorProps) {
  return (
    <div className="status-selector-grid" role="radiogroup" aria-label="Status da sessão">
      {STATUS_ORDER.map((status) => {
        const active = value === status;
        const statusClass = STATUS_CLASSES[status];
        return (
          <button
            key={status}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            className={`status-option ${statusClass} ${active ? 'active' : ''}`.trim()}
            onClick={() => onChange(status)}
          >
            <i className={DOT_CLASSES[status]} />
            <span>{STATUS_LABELS[status]}</span>
          </button>
        );
      })}
    </div>
  );
}
