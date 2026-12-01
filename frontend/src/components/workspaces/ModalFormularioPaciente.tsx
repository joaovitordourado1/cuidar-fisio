import { useState } from 'react';
import type { PacienteDemonstrativo } from '../../types/demonstracao';
import { ErroClienteApi } from '../../lib/api';
import { gerarIdLocal } from '../../lib/date-time';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';
import { JanelaModal } from '../ui/ModalDialog';

export function ModalFormularioPaciente({
  initial: inicial,
  onClose: aoFechar,
  conectado = false,
  onSave: aoSalvar,
}: {
  initial: PacienteDemonstrativo | null;
  onClose: () => void;
  conectado?: boolean;
  onSave: (paciente: PacienteDemonstrativo) => Promise<void>;
}) {
  const [nome, definirNome] = useState(inicial?.name || '');
  const [nascimento, definirNascimento] = useState(inicial?.birth || '');
  const [cpf, definirCpf] = useState(inicial?.cpf || '');
  const [telefone, definirTelefone] = useState(inicial?.phone || '');
  const [responsavel, definirResponsavel] = useState(inicial?.responsible || '');
  const [endereco, definirEndereco] = useState(inicial?.address || '');
  const [plano, definirPlano] = useState<'Particular' | 'Convênio'>(inicial?.plan || 'Particular');
  const [pago, definirPago] = useState(Boolean(inicial?.paid));
  const [erro, definirErro] = useState('');

  const [salvando, definirSalvando] = useState(false);
  const enviarFormulario = async () => {
    if (!nome.trim()) {
      definirErro('Informe o nome do paciente.');
      return;
    }
    definirErro('');
    definirSalvando(true);
    try {
      await aoSalvar({
      id: inicial?.id || gerarIdLocal(),
      name: nome.trim(),
      birth: nascimento,
      cpf,
      phone: telefone,
      responsible: responsavel,
      address: endereco,
      plan: plano,
      paid: pago,
      used: inicial?.used || 0,
      total: inicial?.total || 10,
      });
    } catch (falha) {
      definirErro(falha instanceof ErroClienteApi && falha.details.length ? falha.details.map((d) => d.message).join(' ') : 'Não foi possível salvar o paciente.');
    } finally {
      definirSalvando(false);
    }
  };

  return (
    <JanelaModal
      titulo={inicial ? 'Editar paciente' : 'Novo paciente'}
      aoFechar={aoFechar}
      acoes={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primary" onClick={enviarFormulario} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar paciente'}
          </Botao>
        </>
      }
    >
      <div className="form-grid">
        <CampoFormulario rotulo="Nome completo" larguraTotal>
          <input value={nome} onChange={(e) => definirNome(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Data de nascimento">
          <input type="date" value={nascimento} onChange={(e) => definirNascimento(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="CPF">
          <input value={cpf} onChange={(e) => definirCpf(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Telefone">
          <input value={telefone} onChange={(e) => definirTelefone(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Responsável">
          <input value={responsavel} onChange={(e) => definirResponsavel(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Endereço" larguraTotal>
          <input value={endereco} onChange={(e) => definirEndereco(e.target.value)} />
        </CampoFormulario>
        {!conectado && <>
        <CampoFormulario rotulo="Modalidade">
          <select
            value={plano}
            onChange={(e) => definirPlano(e.target.value as 'Particular' | 'Convênio')}
          >
            <option value="Particular">Particular</option>
            <option value="Convênio">Convênio</option>
          </select>
        </CampoFormulario>
        <CampoFormulario rotulo="Situação do pacote">
          <select value={String(pago)} onChange={(e) => definirPago(e.target.value === 'true')}>
            <option value="false">Pendente</option>
            <option value="true">Pago</option>
          </select>
        </CampoFormulario>
        </>}
      </div>
      <div className="error" role="alert">{erro}</div>
    </JanelaModal>
  );
}
