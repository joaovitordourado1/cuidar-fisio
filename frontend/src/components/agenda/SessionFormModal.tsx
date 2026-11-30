import React, { useState } from 'react';
import type {
  DadosFormularioSessao,
  DetalheErroApi,
  SessaoApi,
  ItemCatalogoPaciente,
  ItemCatalogoProfissional,
  MesesRepeticao,
  PacoteApi,
  Perfil,
  EscopoEdicaoSerie,
} from '../../types/agenda';
import { ErroClienteApi } from '../../lib/api';
import {
  adicionarMinutosAoHorario,
  montarDataFortalezaRfc3339,
  FUSO_HORARIO_PADRAO,
  extrairDataCivilLocal,
  extrairHorarioLocal,
  formatarDataLegivel,
  formatarIntervaloHorario,
} from '../../lib/date-time';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';
import { JanelaModal } from '../ui/ModalDialog';

export interface PropriedadesModalFormularioSessao {
  sessaoInicial?: SessaoApi | null;
  dataPadrao: string;
  pacientes: ItemCatalogoPaciente[];
  profissionais: ItemCatalogoProfissional[];
  pacotes?: PacoteApi[];
  idUsuarioAtual: string;
  perfilUsuarioAtual: Perfil;
  aoFechar: () => void;
  aoEnviar: (dadosEnvio: DadosFormularioSessao) => Promise<void>;
}

const DURACOES_PREDEFINIDAS = [
  { label: '30 min (ex.: 17:20–17:50)', minutes: 30 },
  { label: '40 min', minutes: 40 },
  { label: '45 min', minutes: 45 },
  { label: '50 min', minutes: 50 },
  { label: '60 min', minutes: 60 },
];

export function ModalFormularioSessao({
  sessaoInicial,
  dataPadrao,
  pacientes,
  profissionais,
  pacotes = [],
  idUsuarioAtual,
  perfilUsuarioAtual,
  aoFechar,
  aoEnviar,
}: PropriedadesModalFormularioSessao) {
  const estaEditando = Boolean(sessaoInicial);
  const pertenceASerie = Boolean(sessaoInicial?.seriesId);
  const dataCivilHoje = extrairDataCivilLocal(new Date().toISOString(), FUSO_HORARIO_PADRAO);
  const dataInicial = sessaoInicial
    ? extrairDataCivilLocal(sessaoInicial.startsAt, sessaoInicial.timeZone)
    : dataPadrao < dataCivilHoje
      ? dataCivilHoje
      : dataPadrao;
  const inicioInicial = sessaoInicial
    ? extrairHorarioLocal(sessaoInicial.startsAt, sessaoInicial.timeZone)
    : '';
  const fimInicial = sessaoInicial
    ? extrairHorarioLocal(sessaoInicial.endsAt, sessaoInicial.timeZone)
    : '';

  const [idPaciente, definirIdPaciente] = useState<string>(
    sessaoInicial?.patientId || pacientes[0]?.id || '',
  );
  const pacotesDoPaciente = pacotes.filter((pkg) => pkg.patientId === idPaciente);
  const [idPacote, definirIdPacote] = useState<string>(
    sessaoInicial?.packageId || pacotesDoPaciente[0]?.id || '',
  );
  const [idProfissional, definirIdProfissional] = useState<string>(
    sessaoInicial?.professionalId ||
      (perfilUsuarioAtual === 'PARTNER' ? idUsuarioAtual : profissionais[0]?.id || idUsuarioAtual),
  );
  const [dados, definirData] = useState<string>(dataInicial);
  const [horarioInicial, definirHorarioInicial] = useState<string>(inicioInicial);
  const [horarioFinal, definirHorarioFinal] = useState<string>(fimInicial);
  const [mesesRepeticao, definirMesesRepeticao] = useState<MesesRepeticao>(0);
  const [escopo, definirEscopo] = useState<EscopoEdicaoSerie>('SINGLE');
  const [enviando, definirEnviando] = useState(false);
  const [mensagemErro, definirMensagemErro] = useState<string>('');
  const [detalhesConflito, definirDetalhesConflito] = useState<DetalheErroApi[]>([]);

  const profissionaisDisponiveis =
    perfilUsuarioAtual === 'PARTNER'
      ? profissionais.filter((profissional) => profissional.id === idUsuarioAtual)
      : profissionais;

  const aplicarDuracaoPredefinida = (minutos: number) => {
    if (!horarioInicial) {
      definirMensagemErro('Informe o horário de início antes de aplicar uma duração rápida.');
      return;
    }
    definirMensagemErro('');
    definirHorarioFinal(adicionarMinutosAoHorario(horarioInicial, minutos));
  };

  const salvar = async () => {
    definirMensagemErro('');
    definirDetalhesConflito([]);
    if (!idPaciente || !dados || !horarioInicial || !horarioFinal || !idProfissional) {
      definirMensagemErro('Preencha paciente, profissional, data, horário de início e fim.');
      return;
    }

    const inicio = montarDataFortalezaRfc3339(dados, horarioInicial);
    const fim = montarDataFortalezaRfc3339(dados, horarioFinal);

    if (new Date(fim) <= new Date(inicio)) {
      definirMensagemErro('O horário de término deve ser posterior ao horário de início.');
      return;
    }

    if (new Date(inicio).getTime() < Date.now()) {
      definirMensagemErro('Não é permitido agendar ou remarcar em uma data ou horário que já passou.');
      return;
    }

    definirEnviando(true);
    try {
      await aoEnviar({
        sessionId: sessaoInicial?.id,
        patientId: idPaciente,
        professionalId: idProfissional,
        ...(!estaEditando ? { packageId: idPacote || null } : {}),
        startsAt: inicio,
        endsAt: fim,
        timeZone: FUSO_HORARIO_PADRAO,
        ...(!estaEditando && perfilUsuarioAtual === 'ADMIN' && mesesRepeticao > 0
          ? { repeatMonths: mesesRepeticao }
          : {}),
        ...(estaEditando && pertenceASerie ? { scope: escopo } : {}),
      });
    } catch (erro) {
      if (erro instanceof ErroClienteApi) {
        const motivos = erro.details
          .filter((detalhe) => detalhe.message && !detalhe.startsAt)
          .map((detalhe) => detalhe.message);
        definirMensagemErro([erro.message, ...new Set(motivos)].join(' '));
        definirDetalhesConflito(erro.details.filter((d) => Boolean(d.startsAt && d.endsAt)));
      } else {
        const mensagem = erro instanceof Error ? erro.message : 'Não foi possível salvar o agendamento.';
        definirMensagemErro(mensagem);
      }
    } finally {
      definirEnviando(false);
    }
  };

  return (
    <JanelaModal
      titulo={estaEditando ? 'Remarcar agendamento' : 'Novo agendamento'}
      aoFechar={aoFechar}
      acoes={
        <>
          <Botao onClick={aoFechar} disabled={enviando}>
            Cancelar
          </Botao>
          <Botao variante="primary" onClick={salvar} disabled={enviando}>
            {enviando
              ? 'Salvando...'
              : estaEditando
                ? 'Salvar remarcação'
                : mesesRepeticao > 0
                  ? `Criar série (${mesesRepeticao} ${mesesRepeticao === 1 ? 'mês' : 'meses'})`
                  : 'Criar agendamento'}
          </Botao>
        </>
      }
    >
      <div className="form-grid">
        <CampoFormulario rotulo="Paciente" htmlFor="session-patient" larguraTotal>
          <select
            id="session-patient"
            value={idPaciente}
            disabled={estaEditando}
            onChange={(e) => {
              const novoId = e.target.value;
              definirIdPaciente(novoId);
              const primeiroPacote = pacotes.find((pkg) => pkg.patientId === novoId);
              definirIdPacote(primeiroPacote?.id || '');
            }}
          >
            {pacientes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </CampoFormulario>

        {!estaEditando && (
          <CampoFormulario rotulo="Pacote de sessões (opcional)" htmlFor="session-package" larguraTotal>
            <select
              id="session-package"
              value={idPacote}
              onChange={(e) => definirIdPacote(e.target.value)}
            >
              <option value="">Sem pacote vinculado (sessão avulsa)</option>
              {pacotesDoPaciente.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular'} ·{' '}
                  {pkg.usedSessions}/{pkg.totalSessions} utilizadas ({pkg.remainingSessions}{' '}
                  restantes)
                </option>
              ))}
            </select>
          </CampoFormulario>
        )}

        <CampoFormulario rotulo="Data" htmlFor="session-date">
          <input
            id="session-date"
            type="date"
            min={dataCivilHoje}
            value={dados}
            onChange={(e) => definirData(e.target.value)}
          />
        </CampoFormulario>

        <CampoFormulario rotulo="Profissional" htmlFor="session-professional">
          <select
            id="session-professional"
            value={idProfissional}
            disabled={perfilUsuarioAtual === 'PARTNER'}
            onChange={(e) => definirIdProfissional(e.target.value)}
          >
            {profissionaisDisponiveis.map((profissional) => (
              <option key={profissional.id} value={profissional.id}>
                {profissional.name}
              </option>
            ))}
          </select>
        </CampoFormulario>

        <CampoFormulario rotulo="Início (horário livre)" htmlFor="session-start">
          <input
            id="session-start"
            type="time"
            step={60}
            value={horarioInicial}
            onChange={(e) => definirHorarioInicial(e.target.value)}
          />
        </CampoFormulario>

        <CampoFormulario rotulo="Fim (horário livre)" htmlFor="session-end">
          <input
            id="session-end"
            type="time"
            step={60}
            value={horarioFinal}
            onChange={(e) => definirHorarioFinal(e.target.value)}
          />
        </CampoFormulario>

        <CampoFormulario rotulo="Ajuste rápido de duração" larguraTotal>
          <div className="segmented">
            {DURACOES_PREDEFINIDAS.map((predefinicao) => (
              <button
                key={predefinicao.minutes}
                type="button"
                onClick={() => aplicarDuracaoPredefinida(predefinicao.minutes)}
              >
                {predefinicao.label}
              </button>
            ))}
          </div>
        </CampoFormulario>

        {!estaEditando && perfilUsuarioAtual === 'ADMIN' && (
          <CampoFormulario rotulo="Repetição semanal (horário fixo)" htmlFor="session-repeat" larguraTotal>
            <select
              id="session-repeat"
              value={mesesRepeticao}
              onChange={(e) => definirMesesRepeticao(Number(e.target.value) as MesesRepeticao)}
            >
              <option value={0}>Não repetir (apenas este dia)</option>
              <option value={1}>Repetir semanalmente por 1 mês</option>
              <option value={2}>Repetir semanalmente por 2 meses</option>
              <option value={3}>Repetir semanalmente por 3 meses</option>
            </select>
          </CampoFormulario>
        )}

        {estaEditando && pertenceASerie && perfilUsuarioAtual === 'ADMIN' && (
          <CampoFormulario rotulo="Alcance da remarcação na série" htmlFor="session-scope" larguraTotal>
            <select
              id="session-scope"
              value={escopo}
              onChange={(e) => definirEscopo(e.target.value as EscopoEdicaoSerie)}
            >
              <option value="SINGLE">Apenas esta ocorrência</option>
              <option value="THIS_AND_FUTURE">
                Esta e as próximas ocorrências (preserva histórico)
              </option>
              <option value="ALL">
                Toda a série pendente (preserva atendimentos já realizados)
              </option>
            </select>
          </CampoFormulario>
        )}
      </div>

      <div className="form-note">
        {mesesRepeticao > 0
          ? `A série semanal manterá o minuto de início e a duração em todas as ocorrências por ${mesesRepeticao} ${mesesRepeticao === 1 ? 'mês' : 'meses'}. Caso alguma data já esteja ocupada, o sistema informará os conflitos sem criar duplicatas.`
          : pertenceASerie
            ? 'Ao remarcar em série, apenas ocorrências confirmadas futuras são ajustadas; atendimentos históricos permanecem intactos.'
            : `Intervalo semiaberto [início, fim) no fuso ${FUSO_HORARIO_PADRAO}: um atendimento das 17:20 às 17:50 permite outro às 17:50–18:20, mas bloqueia sobreposições como 17:40–18:10.`}
      </div>

      <div className="error" role="alert">
        {mensagemErro}
      </div>

      {detalhesConflito.length > 0 && (
        <div className="conflict-list" role="region" aria-label="Ocorrências conflitantes">
          <b>Ocorrências conflitantes identificadas ({detalhesConflito.length}):</b>
          <ul>
            {detalhesConflito.map((detalhe, indice) => {
              const dataConflito = detalhe.startsAt
                ? formatarDataLegivel(extrairDataCivilLocal(detalhe.startsAt, FUSO_HORARIO_PADRAO))
                : '';
              const intervaloConflito =
                detalhe.startsAt && detalhe.endsAt
                  ? formatarIntervaloHorario(detalhe.startsAt, detalhe.endsAt, FUSO_HORARIO_PADRAO)
                  : '';
              return (
                <li key={`${detalhe.field}-${indice}`}>
                  {dataConflito} · {intervaloConflito}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </JanelaModal>
  );
}
