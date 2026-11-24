import React from 'react';

export interface PropriedadesBotao extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: 'default' | 'primary' | 'danger' | 'link' | 'icon';
}

export function Botao({
  variante: variante = 'default',
  className = '',
  children,
  type: tipo = 'button',
  ...rest
}: PropriedadesBotao) {
  const classeBase =
    variante === 'primary'
      ? 'btn primary'
      : variante === 'danger'
        ? 'btn danger'
        : variante === 'link'
          ? 'link'
          : variante === 'icon'
            ? 'icon-btn'
            : 'btn';
  return (
    <button type={tipo} className={`${classeBase} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}
