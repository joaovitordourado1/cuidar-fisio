import { afterEach, expect, it, vi } from 'vitest';
import { agendaApi, ApiClientError, expireSession, onSessionExpired } from '../../src/lib/api';

afterEach(() => vi.unstubAllGlobals());

it('descarta uma resposta que chega depois de a sessão ser encerrada', async () => {
  let respond!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => { respond = resolve; });
  vi.stubGlobal('fetch', vi.fn(() => response));
  const request = agendaApi.listProfessionals('token-ficticio-antigo');
  expireSession('token-ficticio-antigo');
  respond(new Response(JSON.stringify({ items: [{ id: 'old', name: 'Exemplo' }] }), { status: 200 }));
  await expect(request).rejects.toBeInstanceOf(ApiClientError);
  await expect(agendaApi.listProfessionals('token-ficticio-antigo')).rejects.toMatchObject({ status: 401 });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('notifica somente o token que recebeu 401 autenticado', async () => {
  const listener = vi.fn();
  const unsubscribe = onSessionExpired(listener);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
  await expect(agendaApi.login('ficticio@example.test', 'senha-ficticia')).rejects.toMatchObject({ status: 401 });
  expect(listener).not.toHaveBeenCalled();
  await expect(agendaApi.listProfessionals('token-ficticio-expirado')).rejects.toMatchObject({ status: 401 });
  expect(listener).toHaveBeenCalledOnce();
  expect(listener).toHaveBeenCalledWith('token-ficticio-expirado');
  unsubscribe();
});
