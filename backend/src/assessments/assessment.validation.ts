import { BadRequestException } from '@nestjs/common';
import { AssessmentType } from '@prisma/client';

type Detail = { field: string; message: string };
type Data = {
  type: AssessmentType; assessmentDate: Date; complaint: string; history: string | null; goals: string | null;
  respiratoryPattern: string | null; respiratoryEffort: string | null; motorMovement: string | null; motorBalance: string | null;
};

function invalid(detalhes: Detail[]): never {
  throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details: detalhes } });
}
function record(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}
function optionalText(valor: unknown, campo: string, erros: Detail[]): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string' || valor.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(valor)) {
    erros.push({ field: campo, message: 'Informe texto de até 2000 caracteres.' });
    return null;
  }
  return valor.trim() || null;
}

export function validarAvaliacao(corpo: unknown): Data {
  if (!record(corpo)) return invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  if (Object.keys(corpo).some((chave) => !['type', 'assessmentDate', 'complaint', 'history', 'goals', 'specific'].includes(chave))) {
    return invalid([{ field: 'body', message: 'A avaliação contém campos não permitidos.' }]);
  }
  const erros: Detail[] = [];
  const tipo = corpo.type === AssessmentType.RESPIRATORY || corpo.type === AssessmentType.MOTOR ? corpo.type : null;
  if (!tipo) erros.push({ field: 'type', message: 'Selecione RESPIRATORY ou MOTOR.' });

  let assessmentDate: Date | null = null;
  if (typeof corpo.assessmentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(corpo.assessmentDate) && !corpo.assessmentDate.startsWith('0000')) {
    const dataAvaliacao = new Date(`${corpo.assessmentDate}T00:00:00.000Z`);
    if (!Number.isNaN(dataAvaliacao.getTime()) && dataAvaliacao.toISOString().slice(0, 10) === corpo.assessmentDate) assessmentDate = dataAvaliacao;
  }
  if (!assessmentDate) erros.push({ field: 'assessmentDate', message: 'Informe uma data válida no formato AAAA-MM-DD.' });
  const complaint = optionalText(corpo.complaint, 'complaint', erros);
  if (!complaint && !erros.some((erro) => erro.field === 'complaint')) erros.push({ field: 'complaint', message: 'Informe a queixa principal.' });
  const history = optionalText(corpo.history, 'history', erros);
  const goals = optionalText(corpo.goals, 'goals', erros);

  let respiratoryPattern: string | null = null, respiratoryEffort: string | null = null;
  let motorMovement: string | null = null, motorBalance: string | null = null;
  if (!record(corpo.specific)) {
    erros.push({ field: 'specific', message: 'Informe os campos do modelo escolhido.' });
  } else if (tipo) {
    const allowed = tipo === AssessmentType.RESPIRATORY ? ['pattern', 'effort'] : ['movement', 'balance'];
    if (Object.keys(corpo.specific).some((chave) => !allowed.includes(chave))) {
      erros.push({ field: 'specific', message: 'Há campos incompatíveis com o modelo escolhido.' });
    }
    if (tipo === AssessmentType.RESPIRATORY) {
      respiratoryPattern = optionalText(corpo.specific.pattern, 'specific.pattern', erros);
      respiratoryEffort = optionalText(corpo.specific.effort, 'specific.effort', erros);
      if (!respiratoryPattern && !respiratoryEffort) erros.push({ field: 'specific', message: 'Preencha ao menos um campo respiratório.' });
    } else {
      motorMovement = optionalText(corpo.specific.movement, 'specific.movement', erros);
      motorBalance = optionalText(corpo.specific.balance, 'specific.balance', erros);
      if (!motorMovement && !motorBalance) erros.push({ field: 'specific', message: 'Preencha ao menos um campo motor.' });
    }
  }
  if (erros.length) return invalid(erros);
  return { type: tipo!, assessmentDate: assessmentDate!, complaint: complaint!, history, goals,
    respiratoryPattern, respiratoryEffort, motorMovement, motorBalance };
}
