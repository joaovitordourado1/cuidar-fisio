import type { Role } from '../../types/agenda';
import { getRoleLabel } from '../../lib/roles';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';

export function SettingsWorkspace({
  userRole: roleUser,
  apiOnline,
  onOpenAuth: onOpenAuth,
  onReset: onReset,
}: {
  userRole: Role;
  apiOnline: boolean;
  onOpenAuth: () => void;
  onReset: () => void;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Seu espaço"
        title="Configurações"
        subtitle="Gerencie seu perfil de acesso."
      />
      <Panel
        title="Perfil de acesso"
        subtitle="Alterne entre Administradora e Fisioterapeuta Parceira para validar permissões."
      >
        <div className="mini-panel">
          <p>
            Role ativo:{' '}
            <b>{getRoleLabel(roleUser)}</b> · Modo:{' '}
            <b>{apiOnline ? 'Conectado' : 'Demonstração local'}</b>
          </p>
          <div className="inline-actions">
            <Button variant="primary" onClick={onOpenAuth}>
              Gerenciar acesso
            </Button>
            <Button onClick={onReset}>Recarregar dados</Button>
          </div>
        </div>
      </Panel>
    </>
  );
}
