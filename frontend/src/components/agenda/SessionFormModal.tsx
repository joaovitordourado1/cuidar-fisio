import React, { useRef, useState } from 'react';
import { isClinicManager } from '../../lib/roles';
import type {
  SessionFormData,
  ApiErrorDetail,
  ApiSession,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  RepeatMonths,
  ApiPackage,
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

export interface SessionFormModalProps {
  sessionInitial?: ApiSession | null;
  dataDefault: string;
  patients: PatientCatalogItem[];
  professionals: ProfessionalCatalogItem[];
  packages?: ApiPackage[];
  idUserCurrent: string;
  roleUserCurrent: Role;
  professionalFilter?: string;
  onClose: () => void;
  onSubmit: (payload: SessionFormData) => Promise<void>;
}

const DURATION_PRESETS = [
  { label: '30 min (ex.: 17:20–17:50)', minutes: 30 },
  { label: '40 min', minutes: 40 },
  { label: '45 min', minutes: 45 },
  { label: '50 min', minutes: 50 },
  { label: '60 min', minutes: 60 },
];

export function SessionFormModal({
  sessionInitial,
  dataDefault,
  patients,
  professionals,
  packages = [],
  idUserCurrent,
  roleUserCurrent,
  professionalFilter,
  onClose,
  onSubmit,
}: SessionFormModalProps) {
  const isEditing = Boolean(sessionInitial);
  const belongsToSeries = Boolean(sessionInitial?.seriesId);
  const todayCivilDate = extractLocalCivilDate(new Date().toISOString(), DEFAULT_TIME_ZONE);
  const dataInitial = sessionInitial
    ? extractLocalCivilDate(sessionInitial.startsAt, sessionInitial.timeZone)
    : dataDefault < todayCivilDate
      ? todayCivilDate
      : dataDefault;
  const startInitial = sessionInitial
    ? extractLocalTimeHHMM(sessionInitial.startsAt, sessionInitial.timeZone)
    : '';
  const endInitial = sessionInitial
    ? extractLocalTimeHHMM(sessionInitial.endsAt, sessionInitial.timeZone)
    : '';

  const [patientId, setIdPatient] = useState<string>(
    sessionInitial?.patientId || '',
  );
  const packagesOfPatient = packages.filter((pkg) => pkg.patientId === patientId);
  const [packageId, setIdPackage] = useState<string>(
    sessionInitial?.packageId || '',
  );
  const [professionalId, setIdProfessional] = useState<string>(
    sessionInitial?.professionalId ||
      (roleUserCurrent === 'PARTNER' ? idUserCurrent : professionals.some((p) => p.id === professionalFilter) ? professionalFilter! : ''),
  );
  const [data, setData] = useState<string>(dataInitial);
  const [timeInitial, setTimeInitial] = useState<string>(startInitial);
  const [timeEnd, setTimeEnd] = useState<string>(endInitial);
  const [serviceLocation, setServiceLocation] = useState<'' | 'CLINIC' | 'HOME'>('');
  const [repeatMonths, setMonthsRepeat] = useState<RepeatMonths>(0);
  const [scope, setScope] = useState<SeriesEditScope>('SINGLE');
  const [submitting, setSubmitting] = useState(false);
  const [messageError, setMessageError] = useState<string>('');
  const [detailsConflict, setDetailsConflict] = useState<ApiErrorDetail[]>([]);
  const initialValues = useRef({ patientId, packageId, professionalId, data, timeInitial, timeEnd, repeatMonths, scope, serviceLocation });
  const dirty = JSON.stringify({ patientId, packageId, professionalId, data, timeInitial, timeEnd, repeatMonths, scope, serviceLocation }) !== JSON.stringify(initialValues.current);

  const professionalsAvailable =
    roleUserCurrent === 'PARTNER'
      ? professionals.filter((professional) => professional.id === idUserCurrent)
      : professionals;

  const applyDurationPreset = (minutes: number) => {
    if (!timeInitial) {
      setMessageError('Informe o horário de início antes de aplicar uma duração rápida.');
      return;
    }
    setMessageError('');
    setTimeEnd(addMinutesToTimeHHMM(timeInitial, minutes));
  };

  const save = async () => {
    setMessageError('');
    setDetailsConflict([]);
    if (!patientId || !data || !timeInitial || !timeEnd || !professionalId) {
      setMessageError('Preencha paciente, profissional, data, horário de início e fim.');
      return;
    }
    if (!isEditing && !packageId) {
      setMessageError('Escolha um pacote ou informe que a sessão é avulsa.');
      return;
    }
    if (!isEditing && !serviceLocation) {
      setMessageError('Escolha o local do atendimento.');
      return;
    }

    const startsAt = buildFortalezaRfc3339(data, timeInitial);
    const end = buildFortalezaRfc3339(data, timeEnd);

    if (new Date(end) <= new Date(startsAt)) {
      setMessageError('O horário de término deve ser posterior ao horário de início.');
      return;
    }

    if (new Date(startsAt).getTime() < Date.now()) {
      setMessageError('Não é permitido agendar ou remarcar em uma data ou horário que já passou.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        sessionId: sessionInitial?.id,
        patientId: patientId,
        professionalId: professionalId,
        ...(!isEditing ? { packageId: packageId === 'none' ? null : packageId } : {}),
        ...(!isEditing && serviceLocation ? { serviceLocation } : {}),
        startsAt: startsAt,
        endsAt: end,
        timeZone: DEFAULT_TIME_ZONE,
        ...(!isEditing && isClinicManager(roleUserCurrent) && repeatMonths > 0
          ? { repeatMonths: repeatMonths }
          : {}),
        ...(isEditing && belongsToSeries ? { scope: scope } : {}),
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        const reasons = error.details
          .filter((detail) => detail.message && !detail.startsAt)
          .map((detail) => detail.message);
        setMessageError([error.message, ...new Set(reasons)].join(' '));
        setDetailsConflict(error.details.filter((d) => Boolean(d.startsAt && d.endsAt)));
      } else {
        const message = error instanceof Error ? error.message : 'Não foi possível salvar o agendamento.';
        setMessageError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      title={isEditing ? 'Remarcar agendamento' : 'Novo agendamento'}
      onClose={onClose}
      dirty={dirty}
      busy={submitting}
      actions={(requestClose) => (
        <>
          <Button onClick={requestClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={save} disabled={submitting}>
            {submitting
              ? 'Salvando...'
              : isEditing
                ? 'Salvar remarcação'
                : repeatMonths > 0
                  ? `Criar série (${repeatMonths} ${repeatMonths === 1 ? 'mês' : 'meses'})`
                  : 'Criar agendamento'}
          </Button>
        </>
      )}
    >
      <div className="form-grid">
        <FormField label="Paciente" htmlFor="session-patient" fullWidth>
          <select
            id="session-patient"
            value={patientId}
            disabled={isEditing}
            onChange={(e) => {
              const newId = e.target.value;
              setIdPatient(newId);
              setIdPackage('');
            }}
          >
            <option value="" disabled>Selecione um paciente</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </FormField>

        {!isEditing && (
          <FormField label="Pacote de sessões" htmlFor="session-packageRecord" fullWidth>
            <select
              id="session-packageRecord"
              value={packageId}
              onChange={(e) => setIdPackage(e.target.value)}
            >
              <option value="" disabled>Selecione uma opção</option>
              <option value="none">Sem pacote vinculado (sessão avulsa)</option>
              {packagesOfPatient.map((pkg) => (
                <option key={pkg.id} value={pkg.id} disabled={pkg.remainingSessions <= 0}>
                  {pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular'} ·{' '}
                  {pkg.usedSessions}/{pkg.totalSessions} utilizadas ({pkg.remainingSessions}{' '}
                  restantes)
                </option>
              ))}
            </select>
          </FormField>
        )}

        {!isEditing && (
          <FormField label="Local do atendimento" htmlFor="session-location" fullWidth>
            <select id="session-location" value={serviceLocation} onChange={(e) => setServiceLocation(e.target.value as '' | 'CLINIC' | 'HOME')}>
              <option value="" disabled>Selecione o local</option>
              <option value="CLINIC">Clínica</option>
              <option value="HOME">Domicílio</option>
            </select>
          </FormField>
        )}

        <FormField label="Data" htmlFor="session-date">
          <input
            id="session-date"
            type="date"
            min={todayCivilDate}
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </FormField>

        <FormField label="Profissional" htmlFor="session-professional">
          <select
            id="session-professional"
            value={professionalId}
            disabled={roleUserCurrent === 'PARTNER'}
            onChange={(e) => setIdProfessional(e.target.value)}
          >
            <option value="" disabled>Selecione um profissional</option>
            {professionalsAvailable.map((professional) => (
              <option key={professional.id} value={professional.id}>
                {professional.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Início (horário livre)" htmlFor="session-start">
          <input
            id="session-start"
            type="time"
            step={60}
            value={timeInitial}
            onChange={(e) => setTimeInitial(e.target.value)}
          />
        </FormField>

        <FormField label="Fim (horário livre)" htmlFor="session-end">
          <input
            id="session-end"
            type="time"
            step={60}
            value={timeEnd}
            onChange={(e) => setTimeEnd(e.target.value)}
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

        {!isEditing && isClinicManager(roleUserCurrent) && (
          <FormField label="Repetição semanal (horário fixo)" htmlFor="session-repeat" fullWidth>
            <select
              id="session-repeat"
              value={repeatMonths}
              onChange={(e) => setMonthsRepeat(Number(e.target.value) as RepeatMonths)}
            >
              <option value={0}>Não repetir (apenas este dia)</option>
              <option value={1}>Repetir semanalmente por 1 mês</option>
              <option value={2}>Repetir semanalmente por 2 meses</option>
              <option value={3}>Repetir semanalmente por 3 meses</option>
            </select>
          </FormField>
        )}

        {isEditing && belongsToSeries && isClinicManager(roleUserCurrent) && (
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
        {messageError}
      </div>

      {detailsConflict.length > 0 && (
        <div className="conflict-list" role="region" aria-label="Ocorrências conflitantes">
          <b>Ocorrências conflitantes identificadas ({detailsConflict.length}):</b>
          <ul>
            {detailsConflict.map((detail, index) => {
              const dataConflict = detail.startsAt
                ? formatHumanDate(extractLocalCivilDate(detail.startsAt, DEFAULT_TIME_ZONE))
                : '';
              const intervaloConflict =
                detail.startsAt && detail.endsAt
                  ? formatTimeInterval(detail.startsAt, detail.endsAt, DEFAULT_TIME_ZONE)
                  : '';
              return (
                <li key={`${detail.field}-${index}`}>
                  {dataConflict} · {intervaloConflict}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </ModalDialog>
  );
}
