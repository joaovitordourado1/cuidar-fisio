import React from 'react';

export interface PageHeaderProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}

export function PageHeader({ eyebrow: eyebrow, title: title, subtitle: subtitle, action: action }: PageHeaderProps) {
  return (
    <div className="heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
