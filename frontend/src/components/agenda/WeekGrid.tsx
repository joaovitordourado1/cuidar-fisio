import React from 'react';
import type { ApiSession } from '../../types/agenda';
import {
  extractLocalCivilDate,
  extractLocalTimeHHMM,
  formatTimeInterval,
  getDayShortLabel,
  getDurationMinutes,
  pad2,
  toIsoDate,
} from '../../lib/date-time';
import { STATUS_CLASSES } from '../../lib/status';

export interface WeekGridProps {
  weekDates: Date[];
  todayIso: string;
  sessions: ApiSession[];
  getPatientName: (patientId: string) => string;
  getProfessionalName: (professionalId: string) => string;
  onSelectSession: (session: ApiSession) => void;
}

const HOUR_SLOTS = Array.from({ length: 12 }, (_, index) => 8 + index); // 08:00 até 19:00

export function WeekGrid({
  weekDates,
  todayIso,
  sessions,
  getPatientName,
  getProfessionalName,
  onSelectSession,
}: WeekGridProps) {
  const sessionsForDayAndHour = (dayIso: string, hour: number) =>
    sessions
      .filter((session) => {
        const localDate = extractLocalCivilDate(session.startsAt, session.timeZone);
        if (localDate !== dayIso) return false;
        const [hourStr] = extractLocalTimeHHMM(session.startsAt, session.timeZone).split(':');
        return Number(hourStr) === hour;
      })
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  return (
    <div className="grid-scroll">
      <div className="week-grid">
        <div className="day-head" />
        {weekDates.map((d) => {
          const dayIso = toIsoDate(d);
          return (
            <div key={dayIso} className={`day-head ${dayIso === todayIso ? 'today' : ''}`.trim()}>
              <strong>{d.getDate()}</strong> {getDayShortLabel(d)}
            </div>
          );
        })}

        {HOUR_SLOTS.map((hour) => {
          const hourLabel = `${pad2(hour)}:00`;
          return (
            <React.Fragment key={hourLabel}>
              <div className="time-label">{hourLabel}</div>
              {weekDates.map((d) => {
                const dayIso = toIsoDate(d);
                const slotSessions = sessionsForDayAndHour(dayIso, hour);
                return (
                  <div key={`${dayIso}-${hourLabel}`} className="slot">
                    {slotSessions.map((session) => {
                      const durationMin = getDurationMinutes(session.startsAt, session.endsAt);
                      return (
                        <button
                          key={session.id}
                          type="button"
                          className={`event ${STATUS_CLASSES[session.status]}`}
                          onClick={() => onSelectSession(session)}
                          title={`${getPatientName(session.patientId)} · ${formatTimeInterval(session.startsAt, session.endsAt, session.timeZone)} (${durationMin} min) · ${getProfessionalName(session.professionalId)}`}
                        >
                          <b>{getPatientName(session.patientId)}</b>
                          <span>
                            {formatTimeInterval(session.startsAt, session.endsAt, session.timeZone)} ·{' '}
                            {durationMin}m
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
