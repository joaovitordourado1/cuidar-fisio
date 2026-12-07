import { useRef, useState } from 'react';
import type { DemoPatient } from '../../types/demo';
import { ApiClientError } from '../../lib/api';
import { DEFAULT_TIME_ZONE, extractLocalCivilDate, generateLocalId } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length > 11) return value;
  return digits.replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, '$1-$2');
}

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length > 11) return value;
  if (digits.length <= 2) return digits ? `(${digits}` : '';
  const ddd = digits.slice(0, 2);
  const number = digits.slice(2);
  const prefixLength = number.length > 8 ? 5 : 4;
  const prefix = number.slice(0, prefixLength);
  const suffix = number.slice(prefixLength);
  return `(${ddd}) ${prefix}${suffix ? `-${suffix}` : ''}`;
}

export function PatientFormModal({
  initial: initial,
  onClose: onClose,
  connected = false,
  onSave: onSave,
}: {
  initial: DemoPatient | null;
  onClose: () => void;
  connected?: boolean;
  onSave: (patient: DemoPatient) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [birth, setBirthDate] = useState(initial?.birth || '');
  const [cpf, setCpf] = useState(initial?.cpf || '');
  const [phone, setPhone] = useState(initial?.phone || '');
  const [guardian, setGuardian] = useState(initial?.responsible || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [plan, setPlan] = useState<'Particular' | 'Convênio'>(initial?.plan || 'Particular');
  const [paid, setPaid] = useState(Boolean(initial?.paid));
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const initialValues = useRef({ name, birth, cpf, phone, guardian, address, plan, paid });
  const dirty = JSON.stringify({ name, birth, cpf, phone, guardian, address, plan, paid }) !== JSON.stringify(initialValues.current);

  const today = extractLocalCivilDate(new Date().toISOString(), DEFAULT_TIME_ZONE);
  const age = birth && birth <= today
    ? Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0)
    : null;
  const guardianRequired = age !== null && age < 18;
  const describedBy = (field: string, hint?: string) =>
    [hint, fieldErrors[field] ? `patient-${field}-error` : undefined].filter(Boolean).join(' ') || undefined;
  const fieldError = (field: string) => fieldErrors[field]
    ? <small id={`patient-${field}-error`} className="error">{fieldErrors[field]}</small>
    : null;

  const [saving, setSaving] = useState(false);
  const submitForm = async () => {
    const missing: Record<string, string> = {};
    if (!name.trim()) missing.name = 'Informe o nome do paciente.';
    if (connected) {
      if (!birth) missing.birthDate = 'Informe a data de nascimento.';
      else if (birth > today) missing.birthDate = 'A data de nascimento não pode ser futura.';
      if (!cpf.trim()) missing.cpf = 'Informe o CPF.';
      if (!phone.trim()) missing.phone = 'Informe o telefone.';
      if (!address.trim()) missing.address = 'Informe o endereço.';
    }
    if (guardianRequired && !guardian.trim()) missing.guardian = 'Informe o responsável pelo menor de 18 anos.';
    setFieldErrors(missing);
    if (Object.keys(missing).length) {
      setError('Confira os campos indicados.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSave({
      id: initial?.id || generateLocalId(),
      name: name.trim(),
      birth: birth,
      cpf,
      phone: phone,
      responsible: guardian,
      address: address,
      plan: plan,
      paid: paid,
      used: initial?.used || 0,
      total: initial?.total || 10,
      });
    } catch (failure) {
      if (failure instanceof ApiClientError && failure.details.length) {
        setFieldErrors(Object.fromEntries(failure.details.map((detail) => [detail.field, detail.message])));
      }
      setError(failure instanceof ApiClientError
        ? failure.details.length ? failure.details.map((d) => d.message).join(' ') : failure.message
        : 'Não foi possível salvar o paciente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      title={initial ? 'Editar paciente' : 'Novo paciente'}
      onClose={onClose}
      dirty={dirty}
      busy={saving}
      actions={(requestClose) => (
        <>
          <Button onClick={requestClose} disabled={saving}>Cancelar</Button>
          <Button variant="primary" onClick={submitForm} disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar paciente'}
          </Button>
        </>
      )}
    >
      <div className="form-grid">
        <FormField label="Nome completo" htmlFor="patient-name" required fullWidth>
          <input id="patient-name" autoComplete="name" required aria-invalid={Boolean(fieldErrors.name) || undefined} aria-describedby={describedBy('name')} value={name} onChange={(e) => setName(e.target.value)} />
          {fieldError('name')}
        </FormField>
        <FormField label="Data de nascimento" htmlFor="patient-birth" required={connected}>
          <input id="patient-birth" type="date" autoComplete="bday" max={today} required={connected} aria-invalid={Boolean(fieldErrors.birthDate) || undefined} aria-describedby={describedBy('birthDate')} value={birth} onChange={(e) => setBirthDate(e.target.value)} />
          {fieldError('birthDate')}
        </FormField>
        <FormField label="CPF" htmlFor="patient-cpf" required={connected}>
          <input id="patient-cpf" inputMode="numeric" required={connected} aria-invalid={Boolean(fieldErrors.cpf) || undefined} aria-describedby={describedBy('cpf', 'patient-cpf-hint')} value={formatCpf(cpf)} onChange={(e) => setCpf(e.target.value.replace(/\D/g, '').slice(0, 11))} />
          <small id="patient-cpf-hint">11 dígitos, com ou sem pontuação.</small>
          {fieldError('cpf')}
        </FormField>
        <FormField label="Telefone" htmlFor="patient-phone" required={connected}>
          <input id="patient-phone" type="tel" autoComplete="tel" required={connected} aria-invalid={Boolean(fieldErrors.phone) || undefined} aria-describedby={describedBy('phone', 'patient-phone-hint')} value={formatPhone(phone)} onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '');
            setPhone((digits.length === 13 && digits.startsWith('55') ? digits.slice(2) : digits).slice(0, 11));
          }} />
          <small id="patient-phone-hint">Informe telefone brasileiro com DDD.</small>
          {fieldError('phone')}
        </FormField>
        <FormField label="Responsável" htmlFor="patient-guardian" required={guardianRequired}>
          <input id="patient-guardian" required={guardianRequired} aria-invalid={Boolean(fieldErrors.guardian) || undefined} aria-describedby={describedBy('guardian', 'patient-guardian-hint')} value={guardian} onChange={(e) => setGuardian(e.target.value)} />
          <small id="patient-guardian-hint">Obrigatório para menores de 18 anos.</small>
          {fieldError('guardian')}
        </FormField>
        <FormField label="Endereço" htmlFor="patient-address" required={connected} fullWidth>
          <input id="patient-address" autoComplete="street-address" required={connected} aria-invalid={Boolean(fieldErrors.address) || undefined} aria-describedby={describedBy('address')} value={address} onChange={(e) => setAddress(e.target.value)} />
          {fieldError('address')}
        </FormField>
        {!connected && <>
        <FormField label="Modalidade" htmlFor="patient-plan">
          <select
            id="patient-plan"
            value={plan}
            onChange={(e) => setPlan(e.target.value as 'Particular' | 'Convênio')}
          >
            <option value="Particular">Particular</option>
            <option value="Convênio">Convênio</option>
          </select>
        </FormField>
        <FormField label="Situação do pacote" htmlFor="patient-paid">
          <select id="patient-paid" value={String(paid)} onChange={(e) => setPaid(e.target.value === 'true')}>
            <option value="false">Pendente</option>
            <option value="true">Pago</option>
          </select>
        </FormField>
        </>}
      </div>
      <p className="form-note">Campos marcados com * são obrigatórios.</p>
      <div className="error" role="alert">{error}</div>
    </ModalDialog>
  );
}
