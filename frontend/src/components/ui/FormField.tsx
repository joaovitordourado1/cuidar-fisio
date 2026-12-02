import React from 'react';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  fullWidth?: boolean;
  required?: boolean;
  children: React.ReactNode;
}

export function FormField({ label: label, htmlFor, fullWidth: fullWidth = false, required = false, children }: FormFieldProps) {
  return (
    <div className={`field ${fullWidth ? 'full' : ''}`.trim()}>
      <label htmlFor={htmlFor}>{label}{required && <span aria-hidden="true"> *</span>}</label>
      {children}
    </div>
  );
}
