import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  FinancialEntryDirection,
  Prisma,
  SettlementKind,
} from '@prisma/client';
import { AuthenticatedRequest } from '../access/access.types';
import { requireClinicId } from '../access/roles.policy';
import { PrismaService } from '../prisma/prisma.service';
import { hasUuidFormat } from '../validation/fields';
import {
  parseEntriesQuery,
  parseMonthQuery,
  validateCreateEntry,
  validateCreateReversal,
  validateCreateSettlement,
} from './finance.validation';

type User = AuthenticatedRequest['user'];

const entryInclude = {
  patient: { select: { id: true, name: true } },
  professional: { select: { id: true, name: true } },
  package: { select: { id: true, coverageType: true, totalSessions: true } },
  session: { select: { id: true, startsAt: true, endsAt: true, timeZone: true, status: true, serviceLocation: true } },
  createdBy: { select: { id: true, name: true } },
  settlements: {
    include: { recordedBy: { select: { id: true, name: true } } },
    orderBy: [{ settlementDate: 'asc' as const }, { createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
} satisfies Prisma.FinancialEntryInclude;

type EntryWithRelations = Prisma.FinancialEntryGetPayload<{ include: typeof entryInclude }>;

function computeEntryTotals(settlements: { kind: SettlementKind; amountCents: number }[], amountCents: number) {
  let settledCents = 0;
  let reversedCents = 0;
  for (const s of settlements) {
    if (s.kind === SettlementKind.SETTLEMENT) settledCents += s.amountCents;
    else reversedCents += s.amountCents;
  }
  const netSettledCents = settledCents - reversedCents;
  const remainingCents = amountCents - netSettledCents;
  const status: 'OPEN' | 'PARTIAL' | 'SETTLED' =
    netSettledCents <= 0 ? 'OPEN' : remainingCents <= 0 ? 'SETTLED' : 'PARTIAL';
  return { settledCents, reversedCents, netSettledCents, remainingCents, status };
}

function presentEntry(record: EntryWithRelations) {
  const totals = computeEntryTotals(record.settlements, record.amountCents);
  return {
    id: record.id,
    direction: record.direction,
    category: record.category,
    description: record.description,
    counterparty: record.counterparty,
    competenceMonth: record.competenceMonth,
    dueDate: record.dueDate.toISOString().slice(0, 10),
    amountCents: record.amountCents,
    serviceLocation: record.serviceLocation,
    patientId: record.patientId,
    professionalId: record.professionalId,
    packageId: record.packageId,
    sessionId: record.sessionId,
    patient: record.patient,
    professional: record.professional,
    package: record.package,
    session: record.session
      ? {
          ...record.session,
          startsAt: record.session.startsAt.toISOString(),
          endsAt: record.session.endsAt.toISOString(),
        }
      : null,
    createdBy: record.createdBy,
    createdAt: record.createdAt.toISOString(),
    ...totals,
    settlements: record.settlements.map((s) => ({
      id: s.id,
      entryId: s.entryId,
      kind: s.kind,
      amountCents: s.amountCents,
      settlementDate: s.settlementDate.toISOString().slice(0, 10),
      paymentMethod: s.paymentMethod,
      collectionLocation: s.collectionLocation,
      reversedSettlementId: s.reversedSettlementId,
      reason: s.reason,
      notes: s.notes,
      recordedBy: s.recordedBy,
      createdAt: s.createdAt.toISOString(),
    })),
  };
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async listEntries(user: User, rawQuery: Record<string, unknown>) {
    const clinicId = requireClinicId(user);
    const query = parseEntriesQuery(rawQuery);
    const where: Prisma.FinancialEntryWhereInput = {
      clinicId,
      ...(query.competenceMonth ? { competenceMonth: query.competenceMonth } : {}),
      ...(query.direction ? { direction: query.direction } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    };

    const records = await this.prisma.financialEntry.findMany({
      where,
      include: entryInclude,
      orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });

    const presented = records.map(presentEntry);
    const filtered = query.status ? presented.filter((item) => item.status === query.status) : presented;
    const start = (query.page - 1) * query.limit;
    const pageItems = filtered.slice(start, start + query.limit);

    return {
      totalEntries: filtered.length,
      items: pageItems,
      page: query.page,
      limit: query.limit,
      hasMore: filtered.length > start + query.limit,
    };
  }

  async createEntry(user: User, body: unknown, headerKey?: string) {
    const clinicId = requireClinicId(user);
    const data = validateCreateEntry(body, headerKey);

    if (data.idempotencyKey) {
      const existing = await this.prisma.financialEntry.findUnique({
        where: { clinicId_idempotencyKey: { clinicId, idempotencyKey: data.idempotencyKey } },
        include: entryInclude,
      });
      if (existing) return presentEntry(existing);
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        if (data.patientId) {
          const patient = await tx.patient.findFirst({
            where: { id: data.patientId, clinicId },
            select: { id: true },
          });
          if (!patient) throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Paciente não encontrado.', details: [{ field: 'patientId', message: 'Paciente inválido.' }] } });
        }
        if (data.professionalId) {
          const prof = await tx.professional.findFirst({
            where: { id: data.professionalId, clinicId },
            select: { id: true },
          });
          if (!prof) throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Profissional não encontrada.', details: [{ field: 'professionalId', message: 'Profissional inválida.' }] } });
        }
        if (data.packageId) {
          const pkg = await tx.package.findFirst({
            where: { id: data.packageId, patient: { clinicId } },
            select: { id: true, patientId: true },
          });
          if (!pkg || (data.patientId && pkg.patientId !== data.patientId)) {
            throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Pacote inválido para o paciente.', details: [{ field: 'packageId', message: 'Pacote não encontrado ou pertence a outro paciente.' }] } });
          }
        }
        let resolvedLocation = data.serviceLocation;
        if (data.sessionId) {
          const session = await tx.session.findFirst({
            where: { id: data.sessionId, patient: { clinicId }, professional: { clinicId } },
            select: { id: true, patientId: true, serviceLocation: true },
          });
          if (!session || (data.patientId && session.patientId !== data.patientId)) {
            throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Sessão inválida para o paciente.', details: [{ field: 'sessionId', message: 'Sessão não encontrada ou pertence a outro paciente.' }] } });
          }
          if (!resolvedLocation && session.serviceLocation) {
            resolvedLocation = session.serviceLocation;
          }
        }

        return tx.financialEntry.create({
          data: {
            clinicId,
            direction: data.direction,
            category: data.category,
            description: data.description,
            counterparty: data.counterparty,
            competenceMonth: data.competenceMonth,
            dueDate: data.dueDate,
            amountCents: data.amountCents,
            serviceLocation: resolvedLocation,
            patientId: data.patientId,
            professionalId: data.professionalId,
            packageId: data.packageId,
            sessionId: data.sessionId,
            idempotencyKey: data.idempotencyKey,
            createdById: user.professionalId,
          },
          include: entryInclude,
        });
      });
      return presentEntry(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && data.idempotencyKey) {
        const existing = await this.prisma.financialEntry.findUnique({
          where: { clinicId_idempotencyKey: { clinicId, idempotencyKey: data.idempotencyKey } },
          include: entryInclude,
        });
        if (existing) return presentEntry(existing);
      }
      throw error;
    }
  }

  async createSettlement(user: User, entryId: string, body: unknown, headerKey?: string) {
    const clinicId = requireClinicId(user);
    if (!hasUuidFormat(entryId)) {
      throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Título financeiro não encontrado.', details: [] } });
    }

    const preliminaryKey =
      (body && typeof body === 'object' && !Array.isArray(body) && typeof (body as Record<string, unknown>).idempotencyKey === 'string'
        ? ((body as Record<string, unknown>).idempotencyKey as string).trim()
        : '') || headerKey?.trim() || '';

    if (preliminaryKey) {
      const existingSettlement = await this.prisma.financialSettlement.findUnique({
        where: { idempotencyKey: preliminaryKey },
        select: { entryId: true, entry: { select: { clinicId: true } } },
      });
      if (existingSettlement && existingSettlement.entryId === entryId && existingSettlement.entry.clinicId === clinicId) {
        const entry = await this.prisma.financialEntry.findUniqueOrThrow({ where: { id: entryId }, include: entryInclude });
        return presentEntry(entry);
      }
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "FinancialEntry" WHERE id = ${entryId}::uuid AND "clinicId" = ${clinicId}::uuid FOR UPDATE`;
        if (!locked.length) {
          throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Título financeiro não encontrado.', details: [] } });
        }
        const entry = await tx.financialEntry.findUniqueOrThrow({
          where: { id: entryId },
          include: { settlements: true },
        });
        const data = validateCreateSettlement(body, entry, headerKey);

        if (data.idempotencyKey) {
          const dup = await tx.financialSettlement.findUnique({
            where: { idempotencyKey: data.idempotencyKey },
            select: { entryId: true },
          });
          if (dup && dup.entryId === entryId) {
            return tx.financialEntry.findUniqueOrThrow({ where: { id: entryId }, include: entryInclude });
          }
          if (dup) {
            throw new ConflictException({ error: { code: 'CONFLICT', message: 'Chave de idempotência já utilizada em outro título.', details: [] } });
          }
        }

        const totals = computeEntryTotals(entry.settlements, entry.amountCents);
        if (data.amountCents > totals.remainingCents) {
          throw new ConflictException({
            error: {
              code: 'CONFLICT',
              message: 'O valor da liquidação excede o saldo em aberto do título.',
              details: [{ field: 'amountCents', message: `Saldo em aberto atual: ${totals.remainingCents} centavos.` }],
            },
          });
        }

        await tx.financialSettlement.create({
          data: {
            entryId: entry.id,
            kind: SettlementKind.SETTLEMENT,
            amountCents: data.amountCents,
            settlementDate: data.settlementDate,
            paymentMethod: data.paymentMethod,
            collectionLocation: data.collectionLocation,
            notes: data.notes,
            idempotencyKey: data.idempotencyKey,
            recordedById: user.professionalId,
          },
        });

        return tx.financialEntry.findUniqueOrThrow({ where: { id: entry.id }, include: entryInclude });
      });
      return presentEntry(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && preliminaryKey) {
        const dup = await this.prisma.financialSettlement.findUnique({
          where: { idempotencyKey: preliminaryKey },
          select: { entryId: true },
        });
        if (dup && dup.entryId === entryId) {
          const entry = await this.prisma.financialEntry.findUniqueOrThrow({ where: { id: entryId }, include: entryInclude });
          return presentEntry(entry);
        }
      }
      throw error;
    }
  }

  async createReversal(user: User, entryId: string, body: unknown, headerKey?: string) {
    const clinicId = requireClinicId(user);
    if (!hasUuidFormat(entryId)) {
      throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Título financeiro não encontrado.', details: [] } });
    }

    const data = validateCreateReversal(body, headerKey);

    if (data.idempotencyKey) {
      const existing = await this.prisma.financialSettlement.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        select: { entryId: true, entry: { select: { clinicId: true } } },
      });
      if (existing && existing.entryId === entryId && existing.entry.clinicId === clinicId) {
        const entry = await this.prisma.financialEntry.findUniqueOrThrow({ where: { id: entryId }, include: entryInclude });
        return presentEntry(entry);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "FinancialEntry" WHERE id = ${entryId}::uuid AND "clinicId" = ${clinicId}::uuid FOR UPDATE`;
      if (!locked.length) {
        throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Título financeiro não encontrado.', details: [] } });
      }
      const entry = await tx.financialEntry.findUniqueOrThrow({
        where: { id: entryId },
        include: { settlements: true },
      });

      if (data.idempotencyKey) {
        const dup = await tx.financialSettlement.findUnique({
          where: { idempotencyKey: data.idempotencyKey },
          select: { entryId: true },
        });
        if (dup && dup.entryId === entryId) {
          return tx.financialEntry.findUniqueOrThrow({ where: { id: entryId }, include: entryInclude });
        }
        if (dup) {
          throw new ConflictException({ error: { code: 'CONFLICT', message: 'Chave de idempotência já utilizada em outro título.', details: [] } });
        }
      }

      const target = entry.settlements.find(
        (s) => s.id === data.reversedSettlementId && s.kind === SettlementKind.SETTLEMENT,
      );
      if (!target) {
        throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Liquidação original não encontrada neste título.', details: [] } });
      }

      const alreadyReversedCents = entry.settlements
        .filter((s) => s.kind === SettlementKind.REVERSAL && s.reversedSettlementId === target.id)
        .reduce((acc, s) => acc + s.amountCents, 0);

      if (alreadyReversedCents + data.amountCents > target.amountCents) {
        throw new ConflictException({
          error: {
            code: 'CONFLICT',
            message: 'O valor do estorno excede o valor disponível da liquidação selecionada.',
            details: [{ field: 'amountCents', message: `Saldo estornável desta liquidação: ${target.amountCents - alreadyReversedCents} centavos.` }],
          },
        });
      }

      await tx.financialSettlement.create({
        data: {
          entryId: entry.id,
          kind: SettlementKind.REVERSAL,
          amountCents: data.amountCents,
          settlementDate: data.settlementDate,
          paymentMethod: target.paymentMethod,
          collectionLocation: target.collectionLocation,
          reversedSettlementId: target.id,
          reason: data.reason,
          idempotencyKey: data.idempotencyKey,
          recordedById: user.professionalId,
        },
      });

      return tx.financialEntry.findUniqueOrThrow({ where: { id: entry.id }, include: entryInclude });
    });

    return presentEntry(updated);
  }

  async getReconciliation(user: User, rawQuery: Record<string, unknown>) {
    const clinicId = requireClinicId(user);
    const month = parseMonthQuery(rawQuery);
    const [yearNum, monthNum] = month.split('-').map(Number);
    const monthStart = new Date(Date.UTC(yearNum, monthNum - 1, 1));
    const nextMonthStart = new Date(Date.UTC(yearNum, monthNum, 1));

    const [competenceEntries, cashSettlements] = await Promise.all([
      this.prisma.financialEntry.findMany({
        where: { clinicId, competenceMonth: month },
        include: entryInclude,
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.financialSettlement.findMany({
        where: {
          entry: { clinicId },
          settlementDate: { gte: monthStart, lt: nextMonthStart },
        },
        include: {
          entry: { select: { id: true, direction: true, category: true, counterparty: true, description: true, competenceMonth: true } },
          recordedBy: { select: { id: true, name: true } },
        },
        orderBy: [{ settlementDate: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const presentedEntries = competenceEntries.map(presentEntry);

    let expectedReceivablesCents = 0;
    let settledReceivablesCents = 0;
    let pendingReceivablesCents = 0;
    let expectedPayablesCents = 0;
    let settledPayablesCents = 0;
    let pendingPayablesCents = 0;

    for (const entry of presentedEntries) {
      if (entry.direction === FinancialEntryDirection.RECEIVABLE) {
        expectedReceivablesCents += entry.amountCents;
        settledReceivablesCents += entry.netSettledCents;
        pendingReceivablesCents += entry.remainingCents;
      } else {
        expectedPayablesCents += entry.amountCents;
        settledPayablesCents += entry.netSettledCents;
        pendingPayablesCents += entry.remainingCents;
      }
    }

    let receivedCashCents = 0;
    let reversedReceivablesCashCents = 0;
    let paidCashCents = 0;
    let reversedPayablesCashCents = 0;

    for (const s of cashSettlements) {
      if (s.entry.direction === FinancialEntryDirection.RECEIVABLE) {
        if (s.kind === SettlementKind.SETTLEMENT) receivedCashCents += s.amountCents;
        else reversedReceivablesCashCents += s.amountCents;
      } else {
        if (s.kind === SettlementKind.SETTLEMENT) paidCashCents += s.amountCents;
        else reversedPayablesCashCents += s.amountCents;
      }
    }

    const netReceivedCashCents = receivedCashCents - reversedReceivablesCashCents;
    const netPaidCashCents = paidCashCents - reversedPayablesCashCents;

    return {
      month,
      competence: {
        expectedReceivablesCents,
        settledReceivablesCents,
        pendingReceivablesCents,
        expectedPayablesCents,
        settledPayablesCents,
        pendingPayablesCents,
      },
      cash: {
        receivedCashCents,
        reversedReceivablesCashCents,
        netReceivedCashCents,
        paidCashCents,
        reversedPayablesCashCents,
        netPaidCashCents,
        netCashCents: netReceivedCashCents - netPaidCashCents,
      },
      entries: presentedEntries,
      cashMovements: cashSettlements.map((s) => ({
        id: s.id,
        entryId: s.entryId,
        direction: s.entry.direction,
        category: s.entry.category,
        counterparty: s.entry.counterparty,
        description: s.entry.description,
        competenceMonth: s.entry.competenceMonth,
        kind: s.kind,
        amountCents: s.amountCents,
        settlementDate: s.settlementDate.toISOString().slice(0, 10),
        paymentMethod: s.paymentMethod,
        collectionLocation: s.collectionLocation,
        reason: s.reason,
        recordedBy: s.recordedBy,
        createdAt: s.createdAt.toISOString(),
      })),
    };
  }
}
