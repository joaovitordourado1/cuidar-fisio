export type FinancialEntryDirection = 'RECEIVABLE' | 'PAYABLE';
export type FinancialEntryCategory =
  | 'PATIENT_BILLING'
  | 'CLINIC_TRANSFER'
  | 'PARTNER_PAYMENT'
  | 'OPERATIONAL_EXPENSE';
export type PaymentMethod = 'PIX' | 'CASH' | 'CARD' | 'BANK_TRANSFER';
export type CollectionLocation = 'CLINIC' | 'HOME';
export type SettlementKind = 'SETTLEMENT' | 'REVERSAL';
export type FinancialEntryStatus = 'OPEN' | 'PARTIAL' | 'SETTLED';

export interface ApiFinancialSettlement {
  id: string;
  entryId: string;
  kind: SettlementKind;
  amountCents: number;
  settlementDate: string;
  paymentMethod: PaymentMethod;
  collectionLocation: CollectionLocation | null;
  reversedSettlementId: string | null;
  reason: string | null;
  notes: string | null;
  recordedBy: { id: string; name: string };
  createdAt: string;
}

export interface ApiFinancialEntry {
  id: string;
  direction: FinancialEntryDirection;
  category: FinancialEntryCategory;
  description: string;
  counterparty: string;
  competenceMonth: string;
  dueDate: string;
  amountCents: number;
  serviceLocation: 'CLINIC' | 'HOME' | null;
  patientId: string | null;
  professionalId: string | null;
  packageId: string | null;
  sessionId: string | null;
  patient: { id: string; name: string } | null;
  professional: { id: string; name: string } | null;
  package: { id: string; coverageType: 'PRIVATE' | 'HEALTH_PLAN'; totalSessions: number } | null;
  session: {
    id: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
    status: string;
    serviceLocation: 'CLINIC' | 'HOME' | null;
  } | null;
  createdBy: { id: string; name: string };
  createdAt: string;
  settledCents: number;
  reversedCents: number;
  netSettledCents: number;
  remainingCents: number;
  status: FinancialEntryStatus;
  settlements: ApiFinancialSettlement[];
}

export interface ApiFinancialCashMovement {
  id: string;
  entryId: string;
  direction: FinancialEntryDirection;
  category: FinancialEntryCategory;
  counterparty: string;
  description: string;
  competenceMonth: string;
  kind: SettlementKind;
  amountCents: number;
  settlementDate: string;
  paymentMethod: PaymentMethod;
  collectionLocation: CollectionLocation | null;
  reason: string | null;
  recordedBy: { id: string; name: string };
  createdAt: string;
}

export interface ApiFinancialReconciliation {
  month: string;
  competence: {
    expectedReceivablesCents: number;
    settledReceivablesCents: number;
    pendingReceivablesCents: number;
    expectedPayablesCents: number;
    settledPayablesCents: number;
    pendingPayablesCents: number;
  };
  cash: {
    receivedCashCents: number;
    reversedReceivablesCashCents: number;
    netReceivedCashCents: number;
    paidCashCents: number;
    reversedPayablesCashCents: number;
    netPaidCashCents: number;
    netCashCents: number;
  };
  entries: ApiFinancialEntry[];
  cashMovements: ApiFinancialCashMovement[];
}

export interface CreateFinancialEntryInput {
  direction: FinancialEntryDirection;
  category: FinancialEntryCategory;
  description: string;
  counterparty: string;
  competenceMonth: string;
  dueDate: string;
  amountCents: number;
  serviceLocation?: 'CLINIC' | 'HOME' | null;
  patientId?: string | null;
  professionalId?: string | null;
  packageId?: string | null;
  sessionId?: string | null;
  idempotencyKey?: string;
}

export interface CreateFinancialSettlementInput {
  amountCents: number;
  settlementDate: string;
  paymentMethod: PaymentMethod;
  collectionLocation?: CollectionLocation | null;
  notes?: string;
  idempotencyKey?: string;
}

export interface CreateFinancialReversalInput {
  reversedSettlementId: string;
  amountCents: number;
  settlementDate: string;
  reason: string;
  idempotencyKey?: string;
}
