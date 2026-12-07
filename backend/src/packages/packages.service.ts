import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Package as Package,
  PackageConsumption as ConsumptionPackage,
  PackageConsumptionReason as PackageConsumptionReason,
  PackageCoverageType as PackageCoverageType,
  Prisma,
  Role as Role,
  Session as Appointment,
  SessionStatus as StateAppointment,
} from '@prisma/client';
import { requireClinicId } from '../access/roles.policy';
import { CurrentUser } from '../agenda/agenda.types';
import { validationError, isValidUuid } from '../agenda/agenda.validation';
import { PrismaService } from '../prisma/prisma.service';
import { calculatePackageConsumptionReason, validatePackageCreation } from './packages.validation';

export interface SerializedPackageConsumption {
  id: string;
  packageId: string;
  sessionId: string;
  sessionStatus: StateAppointment;
  sessionStartsAt: string;
  sessionEndsAt: string;
  reason: PackageConsumptionReason;
  recordedById: string;
  recordedAt: string;
}

export interface SerializedPackage {
  id: string;
  patientId: string;
  coverageType: PackageCoverageType;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  completedSessionsCount: number;
  healthPlanBillableAbsencesCount: number;
  consumptions: SerializedPackageConsumption[];
}

type PackageWithConsumptions = Package & {
  consumptions: (ConsumptionPackage & {
    session: Pick<Appointment, 'id' | 'status' | 'startsAt' | 'endsAt'>;
  })[];
};

@Injectable()
export class PackagesService {
  constructor(private readonly prisma: PrismaService) {}

  async listPackages(user: CurrentUser, rawQuery: unknown): Promise<{ items: SerializedPackage[] }> {
    const clinicId = requireClinicId(user);
    const query =
      rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
        ? (rawQuery as Record<string, unknown>)
        : {};
    let patientId: string | undefined;

    if (query.patientId !== undefined && query.patientId !== '') {
      if (!isValidUuid(query.patientId)) {
        throw validationError('Dados inválidos.', [
          { field: 'patientId', message: 'Identificador de paciente inválido.' },
        ]);
      }
      patientId = query.patientId;
    }

    if (user.role === Role.PARTNER && patientId) {
      const hasRelationship = await this.partnerHasRelationshipWithPatient(
        clinicId,
        user.professionalId,
        patientId,
      );
      if (!hasRelationship) {
        return { items: [] };
      }
    }

    const patientFilter: Prisma.PatientWhereInput =
      user.role === Role.PARTNER
        ? {
            clinicId,
            sessions: {
              some: {
                professionalId: user.professionalId,
                status: { not: StateAppointment.CANCELLED },
              },
            },
          }
        : { clinicId };

    const packages = await this.prisma.package.findMany({
      where: {
        ...(patientId ? { patientId: patientId } : {}),
        patient: patientFilter,
      },
      include: {
        consumptions: {
          include: {
            session: { select: { id: true, status: true, startsAt: true, endsAt: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return {
      items: packages.map((packageRecord) => this.serializePackage(packageRecord)),
    };
  }

  async getPackage(user: CurrentUser, packageId: string): Promise<SerializedPackage> {
    const clinicId = requireClinicId(user);
    if (!isValidUuid(packageId)) {
      throw validationError('Dados inválidos.', [
        { field: 'packageId', message: 'Identificador de pacote inválido.' },
      ]);
    }

    const packageRecord = await this.prisma.package.findUnique({
      where: { id: packageId },
      include: {
        patient: { select: { clinicId: true } },
        consumptions: {
          include: {
            session: { select: { id: true, status: true, startsAt: true, endsAt: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!packageRecord || packageRecord.patient.clinicId !== clinicId) {
      throw this.notFound();
    }

    if (user.role === Role.PARTNER) {
      const hasRelationship = await this.partnerHasRelationshipWithPatient(
        clinicId,
        user.professionalId,
        packageRecord.patientId,
      );
      if (!hasRelationship) {
        throw this.notFound();
      }
    }

    return this.serializePackage(packageRecord);
  }

  async createPackage(user: CurrentUser, input: unknown): Promise<SerializedPackage> {
    if (user.role !== Role.USER) {
      throw new ForbiddenException({
        error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
      });
    }
    const clinicId = requireClinicId(user);

    const validated = validatePackageCreation(input);
    const patient = await this.prisma.patient.findFirst({
      where: { id: validated.patientId, clinicId },
    });
    if (!patient) {
      throw validationError('Dados inválidos.', [
        { field: 'patientId', message: 'Paciente não encontrado.' },
      ]);
    }

    const created = await this.prisma.package.create({
      data: {
        patientId: validated.patientId,
        totalSessions: validated.totalSessions,
        coverageType: validated.coverageType,
      },
      include: {
        consumptions: {
          include: {
            session: { select: { id: true, status: true, startsAt: true, endsAt: true } },
          },
        },
      },
    });

    return this.serializePackage(created);
  }

  /**
   * Sincroniza o registro de consumo de uma sessão dentro da mesma transação de mudança de status.
   * Mantém chave única por `sessionId` na tabela `PackageConsumption` como fonte única da verdade do saldo,
   * evitando consumo duplicado e ajustando o saldo imediatamente em correções.
   */
  async syncConsumptionInTransaction(
    tx: Prisma.TransactionClient,
    appointment: Pick<Appointment, 'id' | 'packageId'>,
    newStatus: StateAppointment,
    authorProfessionalId: string,
    instant: Date,
  ): Promise<void> {
    if (!appointment.packageId) return;

    // Serializa leituras do saldo entre atendimentos concorrentes do mesmo pacote.
    await tx.$queryRaw`SELECT id FROM "Package" WHERE id = ${appointment.packageId}::uuid FOR UPDATE`;

    const packageRecord = await tx.package.findUnique({
      where: { id: appointment.packageId },
      include: { consumptions: { select: { id: true, sessionId: true } } },
    });
    if (!packageRecord) return;

    const expectedReason = calculatePackageConsumptionReason(newStatus, packageRecord.coverageType);
    const existingConsumption = packageRecord.consumptions.find(
      (item) => item.sessionId === appointment.id,
    );

    if (expectedReason === null) {
      if (existingConsumption) {
        await tx.packageConsumption.delete({
          where: { sessionId: appointment.id },
        });
      }
      return;
    }

    if (existingConsumption) {
      await tx.packageConsumption.update({
        where: { sessionId: appointment.id },
        data: {
          reason: expectedReason,
          recordedById: authorProfessionalId,
          updatedAt: instant,
        },
      });
      return;
    }

    if (packageRecord.consumptions.length >= packageRecord.totalSessions) {
      throw validationError('O pacote selecionado já atingiu o limite total de sessões.', [
        { field: 'packageId', message: 'Não há saldo de sessões disponível neste pacote.' },
      ]);
    }

    await tx.packageConsumption.create({
      data: {
        packageId: packageRecord.id,
        sessionId: appointment.id,
        reason: expectedReason,
        recordedById: authorProfessionalId,
        createdAt: instant,
        updatedAt: instant,
      },
    });
  }

  private async partnerHasRelationshipWithPatient(
    clinicId: string,
    professionalId: string,
    patientId: string,
  ): Promise<boolean> {
    const appointment = await this.prisma.session.findFirst({
      where: {
        professionalId: professionalId,
        patientId: patientId,
        patient: { clinicId },
        status: { not: StateAppointment.CANCELLED },
      },
      select: { id: true },
    });
    return Boolean(appointment);
  }

  private notFound() {
    return new NotFoundException({
      error: { code: 'NOT_FOUND', message: 'Pacote não encontrado.', details: [] },
    });
  }

  private serializePackage(packageRecord: PackageWithConsumptions): SerializedPackage {
    const completedSessions = packageRecord.consumptions.filter(
      (item) => item.reason === PackageConsumptionReason.COMPLETED_ATTENDANCE,
    ).length;
    const countedHealthPlanAbsences = packageRecord.consumptions.filter(
      (item) => item.reason === PackageConsumptionReason.UNNOTIFIED_HEALTH_PLAN_ABSENCE,
    ).length;
    const usedSessions = packageRecord.consumptions.length;
    const remainingSessions = Math.max(0, packageRecord.totalSessions - usedSessions);

    return {
      id: packageRecord.id,
      patientId: packageRecord.patientId,
      coverageType: packageRecord.coverageType,
      totalSessions: packageRecord.totalSessions,
      usedSessions: usedSessions,
      remainingSessions: remainingSessions,
      completedSessionsCount: completedSessions,
      healthPlanBillableAbsencesCount: countedHealthPlanAbsences,
      consumptions: packageRecord.consumptions.map((item) => ({
        id: item.id,
        packageId: item.packageId,
        sessionId: item.sessionId,
        sessionStatus: item.session.status,
        sessionStartsAt: item.session.startsAt.toISOString(),
        sessionEndsAt: item.session.endsAt.toISOString(),
        reason: item.reason,
        recordedById: item.recordedById,
        recordedAt: item.updatedAt.toISOString(),
      })),
    };
  }
}
