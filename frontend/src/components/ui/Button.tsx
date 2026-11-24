import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger' | 'link' | 'icon';
}

export function Button({
  variant = 'default',
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const baseClass =
    variant === 'primary'
      ? 'btn primary'
      : variant === 'danger'
        ? 'btn danger'
        : variant === 'link'
          ? 'link'
          : variant === 'icon'
            ? 'icon-btn'
            : 'btn';
  return (
    <button type={type} className={`${baseClass} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}
