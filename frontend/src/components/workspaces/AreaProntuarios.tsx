import type { PacienteDemonstrativo, EvolucaoDemonstrativa } from '../../types/demonstracao';
import { obterIniciais } from '../../lib/date-time';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';

export function AreaProntuarios({
  patients: pacientes,
  evolutions: evolucoes,
  onOpenPatient: aoAbrirPaciente,
}: {
  patients: PacienteDemonstrativo[];
  evolutions: EvolucaoDemonstrativa[];
  onOpenPatient: () => void;
}) {
  return (
    <>
      <CabecalhoPagina
        sobretitulo="Registro clínico"
        titulo="Prontuários"
        subtitulo="Avaliações e evoluções reunidas em um só lugar."
      />
      <div className="notice">
        Demonstração com dados fictícios. Selecione um paciente na aba Pacientes para visualizar ou
        registrar avaliações e evoluções clínicas.
      </div>
      <Painel
        titulo="Prontuários dos pacientes"
        subtitulo={`${evolucoes.length} evolução(ões) registradas`}
      >
        <div className="simple-list">
          {pacientes.map((p) => (
            <div key={p.id} className="list-row">
              <div className="avatar">{obterIniciais(p.name)}</div>
              <div className="grow">
                <b>{p.name}</b>
                <p>
                  {evolucoes.filter((ev) => ev.pid === p.id).length} evolução(ões) · {p.plan}
                </p>
              </div>
              <Botao variante="link" onClick={aoAbrirPaciente}>
                Abrir ficha →
              </Botao>
            </div>
          ))}
        </div>
      </Painel>
    </>
  );
}
