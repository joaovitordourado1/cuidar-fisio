import { describe, expect, it } from 'vitest';
import {
  buildUrlWithSection,
  readSectionFromSearch,
  resolvePermittedSection,
} from '../../src/lib/section-url';

describe('section-url', () => {
  it('lê seções válidas a partir do parâmetro ?secao e usa Agenda como padrão', () => {
    expect(readSectionFromSearch('')).toBe('Agenda');
    expect(readSectionFromSearch('?secao=pacientes')).toBe('Pacientes');
    expect(readSectionFromSearch('?secao=prontuarios')).toBe('Prontuários');
    expect(readSectionFromSearch('?secao=financeiro')).toBe('Financeiro');
    expect(readSectionFromSearch('?secao=relatorios')).toBe('Relatórios');
    expect(readSectionFromSearch('?secao=usuarios')).toBe('Usuários');
    expect(readSectionFromSearch('?secao=configuracoes')).toBe('Configurações');
    expect(readSectionFromSearch('?secao=invalida')).toBe('Agenda');
  });

  it('bloqueia seções restritas para parceira ao restaurar a URL', () => {
    expect(resolvePermittedSection('Financeiro', 'PARTNER')).toBe('Agenda');
    expect(resolvePermittedSection('Usuários', 'PARTNER')).toBe('Agenda');
    expect(resolvePermittedSection('Pacientes', 'PARTNER')).toBe('Pacientes');
    expect(resolvePermittedSection('Financeiro', 'USER')).toBe('Financeiro');
    expect(resolvePermittedSection('Usuários', 'ADMIN')).toBe('Usuários');
    expect(resolvePermittedSection('Agenda', 'ADMIN')).toBe('Usuários');
    expect(resolvePermittedSection('Prontuários', 'ADMIN')).toBe('Usuários');
  });

  it('atualiza ?secao na URL e remove o parâmetro quando volta para Agenda', () => {
    expect(buildUrlWithSection('http://localhost:3000/', 'Pacientes')).toBe('/?secao=pacientes');
    expect(buildUrlWithSection('http://localhost:3000/?secao=pacientes', 'Prontuários')).toBe(
      '/?secao=prontuarios',
    );
    expect(buildUrlWithSection('http://localhost:3000/?secao=pacientes', 'Agenda')).toBe('/');
    expect(buildUrlWithSection('http://localhost:3000/?outro=1', 'Financeiro')).toBe(
      '/?outro=1&secao=financeiro',
    );
    expect(buildUrlWithSection('http://localhost:3000/?outro=1&secao=financeiro', 'Agenda')).toBe(
      '/?outro=1',
    );
  });
});
