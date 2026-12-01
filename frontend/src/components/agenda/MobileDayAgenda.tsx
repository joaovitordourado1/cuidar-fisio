import React from 'react';
import type { ApiSession } from '../../types/agenda';
import {
  formatTimeInterval,
  getDayShortLabel,
  getDurationMinutes,
  toIsoDate,
} from '../../lib/date-time';
import { STATUS_CLASSES, STATUS_LABELS } from '../../lib/status';

export interface MobileDayAgendaProps {
  weekDates: Date[];
  dataSelected: string;
  onSelectData: (isoDate: string) => void;
  daySessions: ApiSession[];
  getPatientName: (patientId: string) => string;
  getProfessionalName: (professionalId: string) => string;
  onSelectSession: (session: ApiSession) => void;
}

export function MobileDayAgenda({
  weekDates: weekDates,
  dataSelected: dataSelected,
  onSelectData: onSelectData,
  daySessions: daySessions,
  getPatientName: getPatientName,
  getProfessionalName: getProfessionalName,
  onSelectSession: onSelectSession,
}: MobileDayAgendaProps) {
  return (
    <>
      <div className="mobile-days">
        {weekDates.map((d) => {
          const dayIso = toIsoDate(d);
          return (
            <button
              key={dayIso}
              type="button"
              className={`mobile-day ${dataSelected === dayIso ? 'active' : ''}`.trim()}
              onClick={() => onSelectData(dayIso)}
            >
              {getDayShortLabel(d).toUpperCase()}
              <strong>{d.getDate()}</strong>
            </button>
          );
        })}
      </div>

      <div className="mobile-events">
        {daySessions.length > 0 ? (
          daySessions.map((session) => {
            const duration = getDurationMinutes(session.startsAt, session.endsAt);
            return (
              <button
                key={session.id}
                type="button"
                className={`mobile-event ${STATUS_CLASSES[session.status]}`}
                onClick={() => onSelectSession(session)}
              >
                <time>{formatTimeInterval(session.startsAt, session.endsAt, session.timeZone)}</time>
                <span>
                  <b>
                    {getPatientName(session.patientId)}
                    {session.seriesId ? ' ↻' : ''}
                  </b>
                  <small>
                    {duration} min · {getProfessionalName(session.professionalId)} ·{' '}
                    {STATUS_LABELS[session.status]}
                  </small>
                </span>
              </button>
            );
          })
        ) : (
          <div className="empty">Nenhum atendimento neste dia.</div>
        )}
      </div>
    </>
  );
}
