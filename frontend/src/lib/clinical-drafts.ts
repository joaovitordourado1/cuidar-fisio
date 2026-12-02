export type ClinicalDraftStore = Map<string, Record<string, string>>;

export function clinicalDraftKey(patientId: string, form: string, model = ''): string {
  return JSON.stringify([patientId, form, model]);
}
