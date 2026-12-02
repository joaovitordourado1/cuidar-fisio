import React from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { WeekGrid } from '../../src/components/agenda/WeekGrid';
import { getWeekDates, parseCivilDate } from '../../src/lib/date-time';
import type { ApiSession } from '../../src/types/agenda';

it('mostra sessões no fim de semana na posição correspondente ao horário', () => {
  const sessions = [
    { id: 'early', patientId: 'p1', professionalId: 'pr', status: 'CONFIRMED', startsAt: '2026-12-05T06:30:00-03:00', endsAt: '2026-12-05T07:00:00-03:00', timeZone: 'America/Fortaleza' },
    { id: 'late', patientId: 'p2', professionalId: 'pr', status: 'CONFIRMED', startsAt: '2026-12-06T21:15:00-03:00', endsAt: '2026-12-06T22:00:00-03:00', timeZone: 'America/Fortaleza' },
  ] as ApiSession[];
  render(<WeekGrid weekDates={getWeekDates(parseCivilDate('2026-12-06'))} todayIso="2026-12-06" sessions={sessions} getPatientName={(id) => id} getProfessionalName={() => 'Profissional'} onSelectSession={vi.fn()} />);
  expect(screen.getByText('06:00')).toBeInTheDocument();
  expect(screen.getByText('21:00')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /p1/ })).toHaveStyle({ top: '44px' });
  expect(screen.getByRole('button', { name: /p2/ })).toHaveStyle({ top: '1283px' });
  expect(screen.getAllByText(/sáb|dom/)).toHaveLength(2);
});
