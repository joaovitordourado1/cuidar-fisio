import type { PacienteDemonstrativo, EvolucaoDemonstrativa } from '../../types/demonstracao';
import { obterIniciais } from '../../lib/date-time';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';

export function AreaProntuarios({
  patients: pacientes,
  evolutions: evolucoes,
  onOpenPatient: aoAbrirPaciente,
  conectado = false,
}: {
  patients: PacienteDemonstrativo[];
  evolutions: EvolucaoDemonstrativa[];
  onOpenPatient: (id: string) => void;
  conectado?: boolean;
}) {
  return (
    <>
      <CabecalhoPagina
        sobretitulo="Registro clínico"
        titulo="Prontuários"
        subtitulo="Avaliações e evoluções reunidas em um só lugar."
      />
      <div className="notice">
        {conectado ? 'Abra a ficha para consultar ou registrar avaliações e evoluções na API.' :
          'Demonstração com dados fictícios. Abra uma ficha para experimentar o prontuário.'}
      </div>
      <Painel
        titulo="Prontuários dos pacientes"
        subtitulo={conectado ? `${pacientes.length} paciente(s) na API` : `${evolucoes.length} evolução(ões) demonstrativas`}
      >
        <div className="simple-list">
          {pacientes.map((p) => (
            <div key={p.id} className="list-row">
              <div className="avatar">{obterIniciais(p.name)}</div>
              <div className="grow">
                <b>{p.name}</b>
                <p>
                  {conectado ? 'Consultar prontuário' : `${evolucoes.filter((ev) => ev.pid === p.id).length} evolução(ões) · ${p.plan}`}
                </p>
              </div>
              <Botao variante="link" onClick={() => aoAbrirPaciente(p.id)}>
                Abrir ficha →
              </Botao>
            </div>
          ))}
        </div>
      </Painel>
    </>
  );
}
