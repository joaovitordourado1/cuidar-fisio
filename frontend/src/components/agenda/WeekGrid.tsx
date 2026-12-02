import React from 'react';
import type { ApiSession } from '../../types/agenda';
import {
  extractLocalCivilDate,
  extractLocalTimeHHMM,
  formatTimeInterval,
  getDayShortLabel,
  getDurationMinutes,
  hasHalfOpenOverlap,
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

const START_HOUR = 8;
const END_HOUR = 20;
const HOUR_HEIGHT_PX = 84;
const PX_PER_MINUTE = HOUR_HEIGHT_PX / 60;

interface PositionedSession {
  session: ApiSession;
  topPx: number;
  heightPx: number;
  columnIndex: number;
  totalColumns: number;
}

function parseMinutesFromGridStart(hhmm: string, startHour: number): number {
  const [textHour, textMinute] = hhmm.split(':');
  return (Number(textHour) - startHour) * 60 + Number(textMinute);
}

export function getGridBounds(sessions: ApiSession[]): { startHour: number; endHour: number } {
  let startHour = START_HOUR;
  let endHour = END_HOUR;
  for (const session of sessions) {
    const minute = parseMinutesFromGridStart(extractLocalTimeHHMM(session.startsAt, session.timeZone), 0);
    startHour = Math.min(startHour, Math.floor(minute / 60));
    endHour = Math.max(endHour, Math.min(24, Math.ceil((minute + getDurationMinutes(session.startsAt, session.endsAt)) / 60)));
  }
  return { startHour, endHour };
}

export function calculateDayPositions(daySessions: ApiSession[], startHour = START_HOUR): PositionedSession[] {
  const sorted = [...daySessions].sort((a, b) => {
    const cmp = a.startsAt.localeCompare(b.startsAt);
    return cmp !== 0 ? cmp : a.endsAt.localeCompare(b.endsAt);
  });

  // Agrupa sessões que se sobrepõem (ex.: profissionais diferentes ou sessão cancelada + nova)
  const clusters: ApiSession[][] = [];
  for (const session of sorted) {
    const lastCluster = clusters[clusters.length - 1];
    if (
      !lastCluster ||
      !lastCluster.some((item) =>
        hasHalfOpenOverlap(item.startsAt, item.endsAt, session.startsAt, session.endsAt),
      )
    ) {
      clusters.push([session]);
    } else {
      lastCluster.push(session);
    }
  }

  const positioned: PositionedSession[] = [];
  for (const group of clusters) {
    const columnsEnd: string[] = [];
    const assignments: { session: ApiSession; columnIndex: number }[] = [];

    for (const session of group) {
      let col = columnsEnd.findIndex(
        (endColumnIso) => new Date(endColumnIso).getTime() <= new Date(session.startsAt).getTime(),
      );
      if (col === -1) {
        col = columnsEnd.length;
        columnsEnd.push(session.endsAt);
      } else {
        columnsEnd[col] = session.endsAt;
      }
      assignments.push({ session: session, columnIndex: col });
    }

    const totalColumns = Math.max(1, columnsEnd.length);
    for (const { session: session, columnIndex: indexColumn } of assignments) {
      const startHHMM = extractLocalTimeHHMM(session.startsAt, session.timeZone);
      const durationMin = getDurationMinutes(session.startsAt, session.endsAt);
      const offsetMinutes = parseMinutesFromGridStart(startHHMM, startHour);
      const topPx = Math.round(offsetMinutes * PX_PER_MINUTE) + 2;
      const visibleDurationMin = Math.min(durationMin, 24 * 60 - parseMinutesFromGridStart(startHHMM, 0));
      const heightRawPx = Math.round(visibleDurationMin * PX_PER_MINUTE) - 4;
      const heightPx = Math.max(26, heightRawPx);

      positioned.push({
        session: session,
        topPx: topPx,
        heightPx: heightPx,
        columnIndex: indexColumn,
        totalColumns: totalColumns,
      });
    }
  }

  return positioned;
}

export function WeekGrid({
  weekDates: weekDates,
  todayIso: todayIso,
  sessions: sessions,
  getPatientName: getPatientName,
  getProfessionalName: getProfessionalName,
  onSelectSession: onSelectSession,
}: WeekGridProps) {
  const { startHour, endHour } = getGridBounds(sessions);
  const hourSlots = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const totalGridHeightPx = hourSlots.length * HOUR_HEIGHT_PX;
  const daySessions = (dayIso: string) =>
    sessions.filter(
      (session) => extractLocalCivilDate(session.startsAt, session.timeZone) === dayIso,
    );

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

        {/* Coluna de rótulos de hora */}
        <div className="time-column" style={{ height: totalGridHeightPx }}>
          {hourSlots.map((hour) => {
            const hourLabel = `${pad2(hour)}:00`;
            return (
              <div
                key={hourLabel}
                className="time-label"
                style={{ height: HOUR_HEIGHT_PX }}
              >
                {hourLabel}
              </div>
            );
          })}
        </div>

        {/* Colunas de cada dia com linha do tempo contínua */}
        {weekDates.map((d) => {
          const dayIso = toIsoDate(d);
          const itensPositioned = calculateDayPositions(daySessions(dayIso), startHour);

          return (
            <div
              key={dayIso}
              className="day-timeline-col"
              style={{ height: totalGridHeightPx }}
            >
              {hourSlots.map((hour) => (
                <div
                  key={`${dayIso}-${hour}`}
                  className="hour-line-cell"
                  style={{ height: HOUR_HEIGHT_PX }}
                />
              ))}

              {itensPositioned.map(({ session: session, topPx: topPx, heightPx: heightPx, columnIndex: indexColumn, totalColumns: totalColumns }) => {
                const durationMin = getDurationMinutes(session.startsAt, session.endsAt);
                const intervalText = formatTimeInterval(
                  session.startsAt,
                  session.endsAt,
                  session.timeZone,
                );
                const widthPct = 100 / totalColumns;
                const leftPct = indexColumn * widthPct;
                const isCompact = heightPx < 44;

                return (
                  <button
                    key={session.id}
                    type="button"
                    className={`event event-timed ${STATUS_CLASSES[session.status]} ${isCompact ? 'compact' : ''}`.trim()}
                    style={{
                      top: `${topPx}px`,
                      height: `${heightPx}px`,
                      left: `calc(${leftPct}% + 4px)`,
                      width: `calc(${widthPct}% - 8px)`,
                    }}
                    onClick={() => onSelectSession(session)}
                    title={`${getPatientName(session.patientId)} · ${intervalText} (${durationMin} min) · ${getProfessionalName(session.professionalId)}`}
                  >
                    <b>
                      {getPatientName(session.patientId)}
                      {session.seriesId ? ' ↻' : ''}
                    </b>
                    <span>
                      {intervalText} · {durationMin}m
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
