import React, { useState } from 'react';
import type {
  ApiErrorDetail,
  ApiSession,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  RepeatMonths,
  Role,
  SeriesEditScope,
} from '../../types/agenda';
import { ApiClientError } from '../../lib/api';
import {
  addMinutesToTimeHHMM,
  buildFortalezaRfc3339,
  DEFAULT_TIME_ZONE,
  extractLocalCivilDate,
  extractLocalTimeHHMM,
  formatHumanDate,
  formatTimeInterval,
} from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

export interface SessionFormSubmitPayload {
  sessionId?: string;
  patientId: string;
  professionalId: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  repeatMonths?: RepeatMonths;
  scope?: SeriesEditScope;
}

export interface SessionFormModalProps {
  initialSession?: ApiSession | null;
  defaultDate: string;
  patients: PatientCatalogItem[];
  professionals: ProfessionalCatalogItem[];
  currentUserId: string;
  currentUserRole: Role;
  onClose: () => void;
  onSubmit: (payload: SessionFormSubmitPayload) => Promise<void>;
}

const DURATION_PRESETS = [
  { label: '30 min (ex.: 17:20–17:50)', minutes: 30 },
  { label: '40 min', minutes: 40 },
  { label: '45 min', minutes: 45 },
  { label: '50 min', minutes: 50 },
  { label: '60 min', minutes: 60 },
];

export function SessionFormModal({
  initialSession,
  defaultDate,
  patients,
  professionals,
  currentUserId,
  currentUserRole,
  onClose,
  onSubmit,
}: SessionFormModalProps) {
  const isEditing = Boolean(initialSession);
  const belongsToSeries = Boolean(initialSession?.seriesId);
  const todayCivilDate = extractLocalCivilDate(new Date().toISOString(), DEFAULT_TIME_ZONE);
  const initialDate = initialSession
    ? extractLocalCivilDate(initialSession.startsAt, initialSession.timeZone)
    : defaultDate < todayCivilDate
      ? todayCivilDate
      : defaultDate;
  const initialStart = initialSession
    ? extractLocalTimeHHMM(initialSession.startsAt, initialSession.timeZone)
    : '';
  const initialEnd = initialSession
    ? extractLocalTimeHHMM(initialSession.endsAt, initialSession.timeZone)
    : '';

  const [patientId, setPatientId] = useState<string>(
    initialSession?.patientId || patients[0]?.id || '',
  );
  const [professionalId, setProfessionalId] = useState<string>(
    initialSession?.professionalId ||
      (currentUserRole === 'PARTNER' ? currentUserId : professionals[0]?.id || currentUserId),
  );
  const [date, setDate] = useState<string>(initialDate);
  const [startTime, setStartTime] = useState<string>(initialStart);
  const [endTime, setEndTime] = useState<string>(initialEnd);
  const [repeatMonths, setRepeatMonths] = useState<RepeatMonths>(0);
  const [scope, setScope] = useState<SeriesEditScope>('SINGLE');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [conflictDetails, setConflictDetails] = useState<ApiErrorDetail[]>([]);

  const availableProfessionals =
    currentUserRole === 'PARTNER'
      ? professionals.filter((pro) => pro.id === currentUserId)
      : professionals;

  const applyDurationPreset = (minutes: number) => {
    if (!startTime) {
      setErrorMessage('Informe o horário de início antes de aplicar uma duração rápida.');
      return;
    }
    setErrorMessage('');
    setEndTime(addMinutesToTimeHHMM(startTime, minutes));
  };

  const handleSave = async () => {
    setErrorMessage('');
    setConflictDetails([]);
    if (!patientId || !date || !startTime || !endTime || !professionalId) {
      setErrorMessage('Preencha paciente, profissional, data, horário de início e fim.');
      return;
    }

    const startsAt = buildFortalezaRfc3339(date, startTime);
    const endsAt = buildFortalezaRfc3339(date, endTime);

    if (new Date(endsAt) <= new Date(startsAt)) {
      setErrorMessage('O horário de término deve ser posterior ao horário de início.');
      return;
    }

    if (new Date(startsAt).getTime() < Date.now()) {
      setErrorMessage('Não é permitido agendar ou remarcar em uma data ou horário que já passou.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        sessionId: initialSession?.id,
        patientId,
        professionalId,
        startsAt,
        endsAt,
        timeZone: DEFAULT_TIME_ZONE,
        ...(!isEditing && currentUserRole === 'ADMIN' && repeatMonths > 0
          ? { repeatMonths }
          : {}),
        ...(isEditing && belongsToSeries ? { scope } : {}),
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
        setConflictDetails(err.details.filter((d) => Boolean(d.startsAt && d.endsAt)));
      } else {
        const msg = err instanceof Error ? err.message : 'Não foi possível salvar o agendamento.';
        setErrorMessage(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      title={isEditing ? 'Remarcar agendamento' : 'Novo agendamento'}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={submitting}>
            {submitting
              ? 'Salvando...'
              : isEditing
                ? 'Salvar remarcação'
                : repeatMonths > 0
                  ? `Criar série (${repeatMonths} ${repeatMonths === 1 ? 'mês' : 'meses'})`
                  : 'Criar agendamento'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <FormField label="Paciente" htmlFor="session-patient" fullWidth>
          <select
            id="session-patient"
            value={patientId}
            disabled={isEditing}
            onChange={(e) => setPatientId(e.target.value)}
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Data" htmlFor="session-date">
          <input
            id="session-date"
            type="date"
            min={todayCivilDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </FormField>

        <FormField label="Profissional" htmlFor="session-professional">
          <select
            id="session-professional"
            value={professionalId}
            disabled={currentUserRole === 'PARTNER'}
            onChange={(e) => setProfessionalId(e.target.value)}
          >
            {availableProfessionals.map((pro) => (
              <option key={pro.id} value={pro.id}>
                {pro.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Início (horário livre)" htmlFor="session-start">
          <input
            id="session-start"
            type="time"
            step={60}
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
          />
        </FormField>

        <FormField label="Fim (horário livre)" htmlFor="session-end">
          <input
            id="session-end"
            type="time"
            step={60}
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
          />
        </FormField>

        <FormField label="Ajuste rápido de duração" fullWidth>
          <div className="segmented">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                onClick={() => applyDurationPreset(preset.minutes)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </FormField>

        {!isEditing && currentUserRole === 'ADMIN' && (
          <FormField label="Repetição semanal (horário fixo)" htmlFor="session-repeat" fullWidth>
            <select
              id="session-repeat"
              value={repeatMonths}
              onChange={(e) => setRepeatMonths(Number(e.target.value) as RepeatMonths)}
            >
              <option value={0}>Não repetir (apenas este dia)</option>
              <option value={1}>Repetir semanalmente por 1 mês</option>
              <option value={2}>Repetir semanalmente por 2 meses</option>
              <option value={3}>Repetir semanalmente por 3 meses</option>
            </select>
          </FormField>
        )}

        {isEditing && belongsToSeries && currentUserRole === 'ADMIN' && (
          <FormField label="Alcance da remarcação na série" htmlFor="session-scope" fullWidth>
            <select
              id="session-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as SeriesEditScope)}
            >
              <option value="SINGLE">Apenas esta ocorrência</option>
              <option value="THIS_AND_FUTURE">
                Esta e as próximas ocorrências (preserva histórico)
              </option>
              <option value="ALL">
                Toda a série pendente (preserva atendimentos já realizados)
              </option>
            </select>
          </FormField>
        )}
      </div>

      <div className="form-note">
        {repeatMonths > 0
          ? `A série semanal manterá o minuto de início e a duração em todas as ocorrências por ${repeatMonths} ${repeatMonths === 1 ? 'mês' : 'meses'}. Caso alguma data já esteja ocupada, o sistema informará os conflitos sem criar duplicatas.`
          : belongsToSeries
            ? 'Ao remarcar em série, apenas ocorrências confirmadas futuras são ajustadas; atendimentos históricos permanecem intactos.'
            : `Intervalo semiaberto [início, fim) no fuso ${DEFAULT_TIME_ZONE}: um atendimento das 17:20 às 17:50 permite outro às 17:50–18:20, mas bloqueia sobreposições como 17:40–18:10.`}
      </div>

      <div className="error" role="alert">
        {errorMessage}
      </div>

      {conflictDetails.length > 0 && (
        <div className="conflict-list" role="region" aria-label="Ocorrências conflitantes">
          <b>Ocorrências conflitantes identificadas ({conflictDetails.length}):</b>
          <ul>
            {conflictDetails.map((detail, idx) => {
              const conflictDate = detail.startsAt
                ? formatHumanDate(extractLocalCivilDate(detail.startsAt, DEFAULT_TIME_ZONE))
                : '';
              const conflictInterval =
                detail.startsAt && detail.endsAt
                  ? formatTimeInterval(detail.startsAt, detail.endsAt, DEFAULT_TIME_ZONE)
                  : '';
              return (
                <li key={`${detail.field}-${idx}`}>
                  {conflictDate} · {conflictInterval}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </ModalDialog>
  );
}
