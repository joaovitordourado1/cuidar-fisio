import { useState } from 'react';
import type { DemoPatient } from '../../types/demo';
import { ApiClientError } from '../../lib/api';
import { generateLocalId } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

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

  const [saving, setSaving] = useState(false);
  const submitForm = async () => {
    if (!name.trim()) {
      setError('Informe o nome do paciente.');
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
      actions={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={submitForm} disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar paciente'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <FormField label="Nome completo" fullWidth>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Data de nascimento">
          <input type="date" value={birth} onChange={(e) => setBirthDate(e.target.value)} />
        </FormField>
        <FormField label="CPF">
          <input value={cpf} onChange={(e) => setCpf(e.target.value)} />
        </FormField>
        <FormField label="Telefone">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </FormField>
        <FormField label="Responsável">
          <input value={guardian} onChange={(e) => setGuardian(e.target.value)} />
        </FormField>
        <FormField label="Endereço" fullWidth>
          <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </FormField>
        {!connected && <>
        <FormField label="Modalidade">
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as 'Particular' | 'Convênio')}
          >
            <option value="Particular">Particular</option>
            <option value="Convênio">Convênio</option>
          </select>
        </FormField>
        <FormField label="Situação do pacote">
          <select value={String(paid)} onChange={(e) => setPaid(e.target.value === 'true')}>
            <option value="false">Pendente</option>
            <option value="true">Pago</option>
          </select>
        </FormField>
        </>}
      </div>
      <div className="error" role="alert">{error}</div>
    </ModalDialog>
  );
}
