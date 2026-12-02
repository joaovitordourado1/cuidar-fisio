import { formatHumanDate, formatTimeInterval } from '../../lib/date-time';
import type { ApiPatientAttendanceItem } from '../../types/agenda';

function formatDurationMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function durationMinutes(startsAt: string, endsAt: string): number {
  const diff = new Date(endsAt).getTime() - new Date(startsAt).getTime();
  return diff > 0 ? Math.round(diff / 60000) : 0;
}

function formatIssuedAt(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Fortaleza',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function AttendancePrintReport({
  patientName,
  birthDate,
  fromDate,
  toDate,
  items,
  issuedAt,
}: {
  patientName: string;
  birthDate?: string;
  fromDate?: string;
  toDate?: string;
  items: ApiPatientAttendanceItem[];
  issuedAt: string;
}) {
  const totalMinutes = items.reduce((acc, item) => acc + durationMinutes(item.startsAt, item.endsAt), 0);
  const professionals = Array.from(new Set(items.map((item) => item.professional.name).filter(Boolean)));
  const periodLabel = fromDate && toDate
    ? `${formatHumanDate(fromDate)} a ${formatHumanDate(toDate)}`
    : fromDate
      ? `A partir de ${formatHumanDate(fromDate)}`
      : toDate
        ? `Até ${formatHumanDate(toDate)}`
        : 'Todos os registros';

  return (
    <section className="print-only attendance-print-report" aria-label="Relatório de comparecimentos">
      <h2>Relatório de comparecimentos</h2>
      <div className="detail-row"><span>Paciente</span><b>{patientName}</b></div>
      {birthDate && <div className="detail-row"><span>Data de nascimento</span><b>{formatHumanDate(birthDate)}</b></div>}
      <div className="detail-row"><span>Período</span><b>{periodLabel}</b></div>
      <div className="detail-row"><span>Total de presenças</span><b>{items.length}</b></div>
      <div className="detail-row"><span>Carga horária total</span><b>{formatDurationMinutes(totalMinutes)}</b></div>
      <div className="detail-row"><span>Profissionais</span><b>{professionals.length ? professionals.join(', ') : 'Não informado'}</b></div>
      <div className="detail-row"><span>Emissão (America/Fortaleza)</span><b>{formatIssuedAt(issuedAt)}</b></div>

      <table className="data-table" style={{ marginTop: 14 }}>
        <thead>
          <tr>
            <th>Data</th>
            <th>Horário</th>
            <th>Duração</th>
            <th>Profissional</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.sessionId}>
              <td>{formatHumanDate(item.attendanceDate)}</td>
              <td>{formatTimeInterval(item.startsAt, item.endsAt, item.timeZone)}</td>
              <td>{formatDurationMinutes(durationMinutes(item.startsAt, item.endsAt))}</td>
              <td>{item.professional.name}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="form-note" style={{ marginTop: 14 }}>
        Relatório operacional de comparecimentos emitido pelo sistema. Este documento não presume nem substitui assinatura ou carimbo profissional.
      </p>
    </section>
  );
}
