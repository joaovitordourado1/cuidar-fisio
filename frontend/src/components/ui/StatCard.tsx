import React from 'react';

export interface StatCardProps {
  label: string;
  value: string | number;
  caption: string;
  icon: string;
}

export function StatCard({ label, value, caption, icon }: StatCardProps) {
  return (
    <div className="stat">
      <div className="stat-top">
        {label}
        <span className="stat-icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <small>{caption}</small>
    </div>
  );
}
