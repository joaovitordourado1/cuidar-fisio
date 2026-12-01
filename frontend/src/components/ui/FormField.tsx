import React from 'react';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  fullWidth?: boolean;
  children: React.ReactNode;
}

export function FormField({ label: label, htmlFor, fullWidth: fullWidth = false, children }: FormFieldProps) {
  return (
    <div className={`field ${fullWidth ? 'full' : ''}`.trim()}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
    </div>
  );
}
