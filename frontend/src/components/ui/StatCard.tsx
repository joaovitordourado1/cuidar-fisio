import React from 'react';

export interface StatCardProps {
  label: string;
  value: string | number;
  legend: string;
  icon: string;
}

export function StatCard({ label: label, value: value, legend: legend, icon }: StatCardProps) {
  return (
    <div className="stat">
      <div className="stat-top">
        {label}
        <span className="stat-icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <small>{legend}</small>
    </div>
  );
}
