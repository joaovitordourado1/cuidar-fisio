import { useEffect, useState, type FormEvent } from 'react';
import type { ApiPackage, ProfessionalCatalogItem } from '../../types/agenda';
import type { DemoPatient } from '../../types/demo';
import type {
  ApiFinancialReconciliation,
  CollectionLocation,
  FinancialEntryCategory,
  FinancialEntryDirection,
  PaymentMethod,
} from '../../types/finance';
import { ApiClientError, financeApi } from '../../lib/api';
import { extractLocalCivilDate, formatHumanDate, generateLocalId } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { StatusPill } from '../ui/StatusPill';

const CATEGORY_LABELS: Record<FinancialEntryCategory, string> = {
  PATIENT_BILLING: 'Cobrança de paciente',
  CLINIC_TRANSFER: 'Repasse da clínica',
  PARTNER_PAYMENT: 'Pagamento à parceira',
  OPERATIONAL_EXPENSE: 'Despesa operacional',
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  CASH: 'Dinheiro',
  CARD: 'Cartão',
  BANK_TRANSFER: 'Transferência bancária',
};

const STATUS_LABELS = {
  OPEN: 'Em aberto',
  PARTIAL: 'Parcial',
  SETTLED: 'Liquidado',
} as const;

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function parseBrlToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!cleaned) return null;
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(value) || value < 1 || value > 100_000_000) return null;
  return value;
}

function csvEscape(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  if (/[",;\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildReconciliationCsv(data: ApiFinancialReconciliation): string {
  const lines: string[] = [
    'Tipo;Data/Vencimento;Competência;Direção;Categoria;Contraparte;Descrição;Status/Evento;Meio;Local;Previsto (R$);Liquidado/Movimento (R$);Estornado (R$);Saldo em aberto (R$);Motivo/Observação',
  ];
  for (const e of data.entries) {
    lines.push(
      [
        'TÍTULO',
        e.dueDate,
        e.competenceMonth,
        e.direction === 'RECEIVABLE' ? 'A receber' : 'A pagar',
        CATEGORY_LABELS[e.category],
        e.counterparty,
        e.description,
        STATUS_LABELS[e.status],
        '',
        e.serviceLocation === 'HOME' ? 'Domicílio' : e.serviceLocation === 'CLINIC' ? 'Clínica' : 'Não informado',
        (e.amountCents / 100).toFixed(2),
        (e.netSettledCents / 100).toFixed(2),
        (e.reversedCents / 100).toFixed(2),
        (e.remainingCents / 100).toFixed(2),
        '',
      ]
        .map(csvEscape)
        .join(';'),
    );
  }
  for (const m of data.cashMovements) {
    lines.push(
      [
        m.kind === 'SETTLEMENT' ? 'CAIXA_LIQUIDAÇÃO' : 'CAIXA_ESTORNO',
        m.settlementDate,
        m.competenceMonth,
        m.direction === 'RECEIVABLE' ? 'Entrada' : 'Saída',
        CATEGORY_LABELS[m.category],
        m.counterparty,
        m.description,
        m.kind === 'SETTLEMENT' ? 'Liquidado' : 'Estornado',
        METHOD_LABELS[m.paymentMethod],
        m.collectionLocation === 'HOME' ? 'Domicílio' : m.collectionLocation === 'CLINIC' ? 'Clínica' : 'Não informado',
        '',
        ((m.kind === 'REVERSAL' ? -m.amountCents : m.amountCents) / 100).toFixed(2),
        m.kind === 'REVERSAL' ? (m.amountCents / 100).toFixed(2) : '0.00',
        '',
        m.reason ?? '',
      ]
        .map(csvEscape)
        .join(';'),
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}

function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.details.length ? error.details.map((d) => d.message).join(' ') : error.message;
  }
  return 'Não foi possível comunicar com a API financeira.';
}

export function ConnectedFinanceWorkspace({
  token,
  patients,
  professionals,
  packages,
}: {
  token: string;
  patients: DemoPatient[];
  professionals: ProfessionalCatalogItem[];
  packages: ApiPackage[];
}) {
  const today = extractLocalCivilDate(new Date().toISOString(), 'America/Fortaleza');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [reconciliation, setReconciliation] = useState<ApiFinancialReconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [notice, setNotice] = useState('');

  // Formulário de novo título
  const [direction, setDirection] = useState<FinancialEntryDirection>('RECEIVABLE');
  const [category, setCategory] = useState<FinancialEntryCategory>('PATIENT_BILLING');
  const [description, setDescription] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [dueDate, setDueDate] = useState(today);
  const [amountInput, setAmountInput] = useState('');
  const [serviceLocation, setServiceLocation] = useState<'' | 'CLINIC' | 'HOME'>('');
  const [patientId, setPatientId] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [entrySaving, setEntrySaving] = useState(false);
  const [entryError, setEntryError] = useState('');

  // Formulário inline de liquidação
  const [settlingEntryId, setSettlingEntryId] = useState<string | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDate, setSettleDate] = useState(today);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('PIX');
  const [settleLocation, setSettleLocation] = useState<'' | CollectionLocation>('');
  const [settleNotes, setSettleNotes] = useState('');
  const [settleSaving, setSettleSaving] = useState(false);
  const [settleError, setSettleError] = useState('');

  // Formulário inline de estorno
  const [reversingTarget, setReversingTarget] = useState<{ entryId: string; settlementId: string; maxCents: number } | null>(null);
  const [reverseAmount, setReverseAmount] = useState('');
  const [reverseDate, setReverseDate] = useState(today);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseSaving, setReverseSaving] = useState(false);
  const [reverseError, setReverseError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    financeApi
      .getReconciliation(token, month)
      .then((data) => {
        if (active) setReconciliation(data);
      })
      .catch((err) => {
        if (active) {
          setReconciliation(null);
          setLoadError(apiErrorMessage(err));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, month, reloadTick]);

  const handleDirectionChange = (next: FinancialEntryDirection) => {
    setDirection(next);
    setCategory(next === 'RECEIVABLE' ? 'PATIENT_BILLING' : 'PARTNER_PAYMENT');
  };

  const handleCreateEntry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEntryError('');
    setNotice('');
    const amountCents = parseBrlToCents(amountInput);
    if (!amountCents) {
      setEntryError('Informe um valor válido em reais (ex.: 150,00).');
      return;
    }
    setEntrySaving(true);
    try {
      await financeApi.createEntry(token, {
        direction,
        category,
        description: description.trim(),
        counterparty: counterparty.trim(),
        competenceMonth: month,
        dueDate,
        amountCents,
        serviceLocation: serviceLocation || null,
        patientId: patientId || null,
        professionalId: professionalId || null,
        packageId: packageId || null,
        idempotencyKey: `entry-${generateLocalId()}-${Date.now()}`,
      });
      setDescription('');
      setCounterparty('');
      setAmountInput('');
      setServiceLocation('');
      setPatientId('');
      setProfessionalId('');
      setPackageId('');
      setNotice('Título financeiro registrado na API.');
      setReloadTick((v) => v + 1);
    } catch (err) {
      setEntryError(apiErrorMessage(err));
    } finally {
      setEntrySaving(false);
    }
  };

  const handleCreateSettlement = async (event: FormEvent<HTMLFormElement>, entryId: string) => {
    event.preventDefault();
    setSettleError('');
    setNotice('');
    const amountCents = parseBrlToCents(settleAmount);
    if (!amountCents) {
      setSettleError('Informe um valor válido em reais para liquidação.');
      return;
    }
    setSettleSaving(true);
    try {
      await financeApi.createSettlement(token, entryId, {
        amountCents,
        settlementDate: settleDate,
        paymentMethod: settleMethod,
        collectionLocation: settleLocation || null,
        notes: settleNotes.trim() || undefined,
        idempotencyKey: `settle-${generateLocalId()}-${Date.now()}`,
      });
      setSettlingEntryId(null);
      setSettleAmount('');
      setSettleNotes('');
      setNotice('Liquidação registrada com sucesso.');
      setReloadTick((v) => v + 1);
    } catch (err) {
      setSettleError(apiErrorMessage(err));
    } finally {
      setSettleSaving(false);
    }
  };

  const handleCreateReversal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reversingTarget) return;
    setReverseError('');
    setNotice('');
    const amountCents = parseBrlToCents(reverseAmount);
    if (!amountCents) {
      setReverseError('Informe um valor válido em reais para estorno.');
      return;
    }
    if (reverseReason.trim().length < 3) {
      setReverseError('Informe o motivo do estorno (mínimo 3 caracteres).');
      return;
    }
    setReverseSaving(true);
    try {
      await financeApi.createReversal(token, reversingTarget.entryId, {
        reversedSettlementId: reversingTarget.settlementId,
        amountCents,
        settlementDate: reverseDate,
        reason: reverseReason.trim(),
        idempotencyKey: `rev-${generateLocalId()}-${Date.now()}`,
      });
      setReversingTarget(null);
      setReverseAmount('');
      setReverseReason('');
      setNotice('Estorno auditado registrado preservando o histórico.');
      setReloadTick((v) => v + 1);
    } catch (err) {
      setReverseError(apiErrorMessage(err));
    } finally {
      setReverseSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!reconciliation) return;
    const csv = buildReconciliationCsv(reconciliation);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `conciliacao-financeira-${reconciliation.month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const patientPackages = patientId ? packages.filter((pkg) => pkg.patientId === patientId) : [];

  return (
    <>
      <PageHeader
        eyebrow="Gestão financeira manual"
        title="Financeiro"
        subtitle="Títulos manuais, recebimentos parciais, repasses, pagamentos à parceira e estornos auditados. Pendências financeiras não bloqueiam presença nem evolução."
        action={
          <div className="inline-actions no-print">
            <input
              aria-label="Mês de referência"
              type="month"
              className="date-input"
              style={{ width: 'auto' }}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <Button disabled={loading || Boolean(loadError) || !reconciliation} onClick={handleExportCsv}>
              ↓ Exportar CSV
            </Button>
            <Button disabled={loading || Boolean(loadError) || !reconciliation} onClick={() => window.print()}>
              🖨 Imprimir conciliação
            </Button>
          </div>
        }
      />

      <div className="notice">
        Valores operacionais reais da API (em centavos inteiros). O saldo de sessões dos pacotes é controlado separadamente e não representa quitação financeira.
      </div>

      {notice && <p role="status" className="notice">{notice}</p>}

      {loadError ? (
        <section className="panel detail-section">
          <p className="error" role="alert">
            {loadError}{' '}
            <Button type="button" onClick={() => setReloadTick((v) => v + 1)}>
              Tentar novamente
            </Button>
          </p>
        </section>
      ) : loading || !reconciliation ? (
        <section className="panel detail-section">
          <p role="status">Carregando conciliação financeira…</p>
        </section>
      ) : (
        <>
          <div className="stats">
            <StatCard
              label="Previsto a receber (competência)"
              value={formatCents(reconciliation.competence.expectedReceivablesCents)}
              legend={`Pendente: ${formatCents(reconciliation.competence.pendingReceivablesCents)}`}
              icon="▤"
            />
            <StatCard
              label="Recebido líquido (caixa do mês)"
              value={formatCents(reconciliation.cash.netReceivedCashCents)}
              legend={`Estornos: ${formatCents(reconciliation.cash.reversedReceivablesCashCents)}`}
              icon="↗"
            />
            <StatCard
              label="Previsto a pagar (competência)"
              value={formatCents(reconciliation.competence.expectedPayablesCents)}
              legend={`Pendente: ${formatCents(reconciliation.competence.pendingPayablesCents)}`}
              icon="↘"
            />
            <StatCard
              label="Saldo líquido de caixa (mês)"
              value={formatCents(reconciliation.cash.netCashCents)}
              legend={`Pago líquido: ${formatCents(reconciliation.cash.netPaidCashCents)}`}
              icon="◷"
            />
          </div>

          <section className="panel detail-section no-print" style={{ marginBottom: 18 }}>
            <h3>Novo título financeiro ({month})</h3>
            <p className="section-caption">
              Cadastre títulos a receber (cobrança de paciente ou repasse da clínica) ou a pagar (pagamento manual à parceira ou despesa).
            </p>
            <form onSubmit={handleCreateEntry}>
              <div className="form-grid">
                <FormField label="Direção" htmlFor="fin-direction">
                  <select
                    id="fin-direction"
                    value={direction}
                    onChange={(e) => handleDirectionChange(e.target.value as FinancialEntryDirection)}
                  >
                    <option value="RECEIVABLE">A receber</option>
                    <option value="PAYABLE">A pagar</option>
                  </select>
                </FormField>
                <FormField label="Categoria" htmlFor="fin-category">
                  <select
                    id="fin-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FinancialEntryCategory)}
                  >
                    {direction === 'RECEIVABLE' ? (
                      <>
                        <option value="PATIENT_BILLING">Cobrança de paciente</option>
                        <option value="CLINIC_TRANSFER">Repasse da clínica</option>
                      </>
                    ) : (
                      <>
                        <option value="PARTNER_PAYMENT">Pagamento à parceira</option>
                        <option value="OPERATIONAL_EXPENSE">Despesa operacional</option>
                      </>
                    )}
                  </select>
                </FormField>
                <FormField label="Contraparte" htmlFor="fin-counterparty">
                  <input
                    id="fin-counterparty"
                    value={counterparty}
                    onChange={(e) => setCounterparty(e.target.value)}
                    placeholder="Paciente, clínica ou profissional"
                    required
                  />
                </FormField>
                <FormField label="Descrição" htmlFor="fin-description">
                  <input
                    id="fin-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex.: Sessões particulares abril"
                    required
                  />
                </FormField>
                <FormField label="Valor (R$)" htmlFor="fin-amount">
                  <input
                    id="fin-amount"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Ex.: 200,00"
                    required
                  />
                </FormField>
                <FormField label="Vencimento" htmlFor="fin-due">
                  <input
                    id="fin-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    required
                  />
                </FormField>
                <FormField label="Local de atendimento (opcional)" htmlFor="fin-location">
                  <select
                    id="fin-location"
                    value={serviceLocation}
                    onChange={(e) => setServiceLocation(e.target.value as '' | 'CLINIC' | 'HOME')}
                  >
                    <option value="">Não informado</option>
                    <option value="CLINIC">Clínica</option>
                    <option value="HOME">Domicílio (cobrança só Pix/dinheiro)</option>
                  </select>
                </FormField>
                <FormField label="Paciente vinculado (opcional)" htmlFor="fin-patient">
                  <select
                    id="fin-patient"
                    value={patientId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPatientId(nextId);
                      setPackageId('');
                      if (nextId && !counterparty) {
                        const found = patients.find((p) => p.id === nextId);
                        if (found) setCounterparty(found.name);
                      }
                    }}
                  >
                    <option value="">Sem vínculo</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </FormField>
                {patientPackages.length > 0 && (
                  <FormField label="Pacote vinculado (opcional)" htmlFor="fin-package">
                    <select id="fin-package" value={packageId} onChange={(e) => setPackageId(e.target.value)}>
                      <option value="">Sem vínculo</option>
                      {patientPackages.map((pkg, idx) => (
                        <option key={pkg.id} value={pkg.id}>
                          Pacote {idx + 1} · {pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular'} ({pkg.totalSessions} sessões)
                        </option>
                      ))}
                    </select>
                  </FormField>
                )}
                {direction === 'PAYABLE' && (
                  <FormField label="Profissional vinculada (opcional)" htmlFor="fin-professional">
                    <select
                      id="fin-professional"
                      value={professionalId}
                      onChange={(e) => {
                        const nextProf = e.target.value;
                        setProfessionalId(nextProf);
                        if (nextProf && !counterparty) {
                          const found = professionals.find((p) => p.id === nextProf);
                          if (found) setCounterparty(found.name);
                        }
                      }}
                    >
                      <option value="">Sem vínculo</option>
                      {professionals.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </FormField>
                )}
              </div>
              {entryError && <p className="error" role="alert">{entryError}</p>}
              <Button type="submit" variant="primary" disabled={entrySaving}>
                {entrySaving ? 'Salvando título…' : 'Criar título financeiro'}
              </Button>
            </form>
          </section>

          <div className="section-grid">
            <Panel
              title={`Títulos da competência ${reconciliation.month}`}
              subtitle={`${reconciliation.entries.length} título(s) registrado(s)`}
            >
              {reconciliation.entries.length === 0 ? (
                <div className="empty">Nenhum título financeiro registrado para {reconciliation.month}.</div>
              ) : (
                <div className="simple-list">
                  {reconciliation.entries.map((entry) => (
                    <div key={entry.id} style={{ padding: '14px 0', borderBottom: '1px solid #eef3f4' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                        <div>
                          <b>{entry.description} · {entry.counterparty}</b>
                          <p style={{ margin: '4px 0', color: '#6b8490', fontSize: 12 }}>
                            {entry.direction === 'RECEIVABLE' ? 'A receber' : 'A pagar'} · {CATEGORY_LABELS[entry.category]} · Vencimento: {formatHumanDate(entry.dueDate)}
                            {entry.serviceLocation ? ` · Local: ${entry.serviceLocation === 'HOME' ? 'Domicílio' : 'Clínica'}` : ''}
                          </p>
                          <p style={{ margin: '4px 0', fontSize: 12 }}>
                            Previsto: <b>{formatCents(entry.amountCents)}</b> · Liquidado líquido: <b>{formatCents(entry.netSettledCents)}</b> · Em aberto: <b>{formatCents(entry.remainingCents)}</b>
                          </p>
                        </div>
                        <StatusPill
                          label={STATUS_LABELS[entry.status]}
                          tone={entry.status === 'SETTLED' ? 'default' : 'amber'}
                        />
                      </div>

                      {entry.remainingCents > 0 && (
                        <div className="inline-actions no-print" style={{ marginTop: 8 }}>
                          <Button
                            type="button"
                            onClick={() => {
                              setSettleError('');
                              setSettlingEntryId(settlingEntryId === entry.id ? null : entry.id);
                              setSettleAmount((entry.remainingCents / 100).toFixed(2).replace('.', ','));
                              setSettleLocation(entry.serviceLocation ?? '');
                            }}
                          >
                            {settlingEntryId === entry.id ? 'Cancelar liquidação' : 'Registrar liquidação'}
                          </Button>
                        </div>
                      )}

                      {settlingEntryId === entry.id && (
                        <form
                          className="no-print"
                          onSubmit={(e) => handleCreateSettlement(e, entry.id)}
                          style={{ marginTop: 10, padding: 12, borderRadius: 10, background: '#f7fafb', border: '1px solid #dfeaee' }}
                        >
                          <div className="form-grid">
                            <FormField label="Valor da liquidação (R$)" htmlFor={`settle-amount-${entry.id}`}>
                              <input
                                id={`settle-amount-${entry.id}`}
                                value={settleAmount}
                                onChange={(e) => setSettleAmount(e.target.value)}
                                required
                              />
                            </FormField>
                            <FormField label="Data do caixa" htmlFor={`settle-date-${entry.id}`}>
                              <input
                                id={`settle-date-${entry.id}`}
                                type="date"
                                value={settleDate}
                                onChange={(e) => setSettleDate(e.target.value)}
                                required
                              />
                            </FormField>
                            <FormField label="Meio de pagamento" htmlFor={`settle-method-${entry.id}`}>
                              <select
                                id={`settle-method-${entry.id}`}
                                value={settleMethod}
                                onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                              >
                                <option value="PIX">Pix</option>
                                <option value="CASH">Dinheiro</option>
                                <option value="CARD">Cartão</option>
                                <option value="BANK_TRANSFER">Transferência bancária</option>
                              </select>
                            </FormField>
                            <FormField label="Local da cobrança" htmlFor={`settle-location-${entry.id}`}>
                              <select
                                id={`settle-location-${entry.id}`}
                                value={settleLocation}
                                onChange={(e) => setSettleLocation(e.target.value as '' | CollectionLocation)}
                              >
                                <option value="">Não informado</option>
                                <option value="CLINIC">Clínica</option>
                                <option value="HOME">Domicílio (somente Pix/dinheiro)</option>
                              </select>
                            </FormField>
                            <FormField label="Observação (opcional)" htmlFor={`settle-notes-${entry.id}`} fullWidth>
                              <input
                                id={`settle-notes-${entry.id}`}
                                value={settleNotes}
                                onChange={(e) => setSettleNotes(e.target.value)}
                              />
                            </FormField>
                          </div>
                          {settleError && <p className="error" role="alert">{settleError}</p>}
                          <Button type="submit" variant="primary" disabled={settleSaving}>
                            {settleSaving ? 'Registrando…' : 'Confirmar liquidação'}
                          </Button>
                        </form>
                      )}

                      {entry.settlements.length > 0 && (
                        <div className="status-history-box" style={{ marginTop: 10 }}>
                          <b>Histórico de liquidações e estornos</b>
                          <div className="status-history-list">
                            {entry.settlements.map((s) => {
                              const alreadyReversed = entry.settlements
                                .filter((r) => r.kind === 'REVERSAL' && r.reversedSettlementId === s.id)
                                .reduce((acc, r) => acc + r.amountCents, 0);
                              const reversible = s.kind === 'SETTLEMENT' ? s.amountCents - alreadyReversed : 0;
                              return (
                                <div key={s.id} className="status-history-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                                  <span>
                                    {s.kind === 'SETTLEMENT' ? 'Liquidação' : 'Estorno'} · {formatHumanDate(s.settlementDate)} · <b>{formatCents(s.amountCents)}</b> · {METHOD_LABELS[s.paymentMethod]}
                                    {s.collectionLocation ? ` (${s.collectionLocation === 'HOME' ? 'Domicílio' : 'Clínica'})` : ''}
                                    {s.reason ? ` · Motivo: ${s.reason}` : ''}
                                    {s.notes ? ` · ${s.notes}` : ''}
                                  </span>
                                  {reversible > 0 && (
                                    <Button
                                      type="button"
                                      variant="link"
                                      className="no-print"
                                      onClick={() => {
                                        setReverseError('');
                                        setReversingTarget({ entryId: entry.id, settlementId: s.id, maxCents: reversible });
                                        setReverseAmount((reversible / 100).toFixed(2).replace('.', ','));
                                        setReverseReason('');
                                      }}
                                    >
                                      Estornar
                                    </Button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {reversingTarget && reversingTarget.entryId === entry.id && (
                        <form
                          className="no-print"
                          onSubmit={handleCreateReversal}
                          style={{ marginTop: 10, padding: 12, borderRadius: 10, background: '#fdf7f6', border: '1px solid #ecd4d2' }}
                        >
                          <b>Estorno auditado (preserva liquidação original)</b>
                          <div className="form-grid" style={{ marginTop: 8 }}>
                            <FormField label="Valor do estorno (R$)" htmlFor="rev-amount">
                              <input id="rev-amount" value={reverseAmount} onChange={(e) => setReverseAmount(e.target.value)} required />
                            </FormField>
                            <FormField label="Data do estorno" htmlFor="rev-date">
                              <input id="rev-date" type="date" value={reverseDate} onChange={(e) => setReverseDate(e.target.value)} required />
                            </FormField>
                            <FormField label="Motivo do estorno" htmlFor="rev-reason" fullWidth>
                              <input
                                id="rev-reason"
                                value={reverseReason}
                                onChange={(e) => setReverseReason(e.target.value)}
                                placeholder="Justificativa obrigatória"
                                minLength={3}
                                required
                              />
                            </FormField>
                          </div>
                          {reverseError && <p className="error" role="alert">{reverseError}</p>}
                          <div className="inline-actions">
                            <Button type="submit" variant="primary" disabled={reverseSaving}>
                              {reverseSaving ? 'Estornando…' : 'Confirmar estorno'}
                            </Button>
                            <Button type="button" onClick={() => setReversingTarget(null)}>
                              Cancelar
                            </Button>
                          </div>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel
              title={`Movimentações de caixa em ${reconciliation.month}`}
              subtitle={`${reconciliation.cashMovements.length} movimentação(ões) por data`}
            >
              {reconciliation.cashMovements.length === 0 ? (
                <div className="empty">Nenhuma movimentação de caixa registrada em {reconciliation.month}.</div>
              ) : (
                <div className="simple-list">
                  {reconciliation.cashMovements.map((m) => (
                    <div key={m.id} className="list-row">
                      <div className="grow">
                        <b>
                          {m.kind === 'SETTLEMENT' ? (m.direction === 'RECEIVABLE' ? 'Recebimento' : 'Pagamento') : 'Estorno'} · {m.counterparty}
                        </b>
                        <p>
                          {formatHumanDate(m.settlementDate)} · {METHOD_LABELS[m.paymentMethod]} · Comp. {m.competenceMonth} · {m.recordedBy.name}
                          {m.reason ? ` · Motivo: ${m.reason}` : ''}
                        </p>
                      </div>
                      <StatusPill
                        label={`${m.kind === 'REVERSAL' ? '−' : ''}${formatCents(m.amountCents)}`}
                        tone={m.kind === 'REVERSAL' ? 'amber' : 'default'}
                      />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
