import type { DemoPatient, DemoEvolution } from '../../types/demo';
import { getInitials } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';

export function MedicalRecordsWorkspace({
  patients: patients,
  evolutions: evolutions,
  onOpenPatient: onOpenPatient,
  connected = false,
}: {
  patients: DemoPatient[];
  evolutions: DemoEvolution[];
  onOpenPatient: (id: string) => void;
  connected?: boolean;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Registro clínico"
        title="Prontuários"
        subtitle="Avaliações e evoluções reunidas em um só lugar."
      />
      <div className="notice">
        {connected ? 'Abra a ficha para consultar ou registrar avaliações e evoluções na API.' :
          'Demonstração com dados fictícios. Abra uma ficha para experimentar o prontuário.'}
      </div>
      <Panel
        title="Prontuários dos pacientes"
        subtitle={connected ? `${patients.length} paciente(s) na API` : `${evolutions.length} evolução(ões) demonstrativas`}
      >
        <div className="simple-list">
          {patients.map((p) => (
            <div key={p.id} className="list-row">
              <div className="avatar">{getInitials(p.name)}</div>
              <div className="grow">
                <b>{p.name}</b>
                <p>
                  {connected ? 'Consultar prontuário' : `${evolutions.filter((ev) => ev.pid === p.id).length} evolução(ões) · ${p.plan}`}
                </p>
              </div>
              <Button variant="link" onClick={() => onOpenPatient(p.id)}>
                Abrir ficha →
              </Button>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
