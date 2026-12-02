import { formatHumanDate } from '../../lib/date-time';
import type { ClinicalAssessment } from '../../types/clinical';

export function AssessmentComparison({ assessments }: { assessments: ClinicalAssessment[] }) {
  if (assessments.length < 2) return null;

  const chronological = [...assessments].sort(
    (a, b) => a.assessmentDate.localeCompare(b.assessmentDate) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );

  // Agrupa medidas com o mesmo nome e unidade (case-insensitive)
  const measureGroups = new Map<
    string,
    { label: string; unit: string; entries: { assessmentId: string; date: string; value: string }[] }
  >();

  for (const assessment of chronological) {
    for (const item of assessment.measurements ?? []) {
      const key = `${item.name.trim().toLowerCase()}::${item.unit.trim().toLowerCase()}`;
      const existing = measureGroups.get(key) ?? {
        label: item.name.trim(),
        unit: item.unit.trim(),
        entries: [],
      };
      existing.entries.push({
        assessmentId: assessment.id,
        date: assessment.assessmentDate,
        value: item.value.trim(),
      });
      measureGroups.set(key, existing);
    }
  }

  const comparableMeasures = Array.from(measureGroups.values());

  return (
    <section aria-label="Comparação de reavaliações" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #edf2f4' }}>
      <h4>Comparação cronológica de reavaliações ({chronological.length})</h4>
      <p className="section-caption">
        Exibição cronológica fiel dos registros sem pontuação, diagnóstico ou valores de referência presumidos.
      </p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Modelo</th>
              <th>Queixa</th>
              <th>Achados / Limitações</th>
              <th>Objetivos / Plano</th>
            </tr>
          </thead>
          <tbody>
            {chronological.map((item) => (
              <tr key={item.id}>
                <td><b>{formatHumanDate(item.assessmentDate)}</b></td>
                <td>{item.type === 'MOTOR' ? 'Motor' : 'Respiratório'} (v{item.templateVersion ?? 1})</td>
                <td>{item.complaint}</td>
                <td>{[item.findings, item.limitations].filter(Boolean).join(' · ') || '—'}</td>
                <td>{[item.goals, item.treatmentPlan].filter(Boolean).join(' · ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {comparableMeasures.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <h4>Comparação de medidas (mesmo nome e unidade)</h4>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Medida</th>
                  <th>Unidade</th>
                  <th>Evolução cronológica</th>
                </tr>
              </thead>
              <tbody>
                {comparableMeasures.map((group) => (
                  <tr key={`${group.label}-${group.unit}`}>
                    <td><b>{group.label}</b></td>
                    <td>{group.unit}</td>
                    <td>
                      {group.entries
                        .map((entry) => `${formatHumanDate(entry.date)}: ${entry.value} ${group.unit}`)
                        .join(' → ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
