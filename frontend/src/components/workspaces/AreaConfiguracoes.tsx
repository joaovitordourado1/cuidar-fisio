import type { Perfil } from '../../types/agenda';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';

export function AreaConfiguracoes({
  userRole: perfilUsuario,
  apiOnline,
  onOpenAuth: aoAbrirAutenticacao,
  onReset: aoRestaurar,
}: {
  userRole: Perfil;
  apiOnline: boolean;
  onOpenAuth: () => void;
  onReset: () => void;
}) {
  return (
    <>
      <CabecalhoPagina
        sobretitulo="Seu espaço"
        titulo="Configurações"
        subtitulo="Gerencie o perfil de acesso e a conexão com a API."
      />
      <Painel
        titulo="Perfil e conexão"
        subtitulo="Alterne entre Administradora e Fisioterapeuta Parceira para validar permissões."
      >
        <div className="mini-panel">
          <p>
            Perfil ativo:{' '}
            <b>{perfilUsuario === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira'}</b> · Modo:{' '}
            <b>{apiOnline ? 'Conectado à API NestJS' : 'Demonstração local'}</b>
          </p>
          <div className="inline-actions">
            <Botao variante="primary" onClick={aoAbrirAutenticacao}>
              Trocar perfil / Autenticar na API
            </Botao>
            <Botao onClick={aoRestaurar}>Recarregar dados</Botao>
          </div>
        </div>
      </Painel>
    </>
  );
}
