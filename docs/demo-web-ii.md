# Roteiro de validação: Demo Web II

Faça o roteiro com um banco local e dados fictícios. Siga as instruções do [README](../README.md) para aplicar as migrações, executar o seed, subir a API e abrir o frontend Next.js. Na tela inicial, informe as credenciais e clique em **Entrar**. Confirme que o frontend mostra **Conectado à API**; o modo demonstração não comprova persistência.

1. Entre como administradora, cadastre um paciente fictício e confirme que ele aparece na busca e no seletor da agenda.
2. No paciente fictício, crie um pacote de 10 sessões. Na agenda, associe o pacote a uma série semanal de um mês, iniciando às 17h20 em data livre, com duração de 30 minutos. Em uma ocorrência, use a opção de remarcação individual. Confirme na semana seguinte que a outra ocorrência manteve o horário.
3. Marque a ocorrência como **Realizado** e salve. Na ficha em **Pacientes**, confira **9 sessões restantes** e uma presença no histórico. Repetir a atualização não deve consumir outra sessão. Alternativa de ensaio: no seed limpo, o atendimento de 01/12/2026 às 17h20 de **Paciente Exemplo** já tem um pacote associado.
4. Abra **Prontuários**, selecione a ficha e salve uma avaliação motora e uma respiratória. Em **Evoluções**, selecione um atendimento do mesmo paciente, informe a data e salve a descrição. Confira data, profissional e ordem do histórico. Recarregue a página, entre novamente e confirme que os registros permanecem.
5. Entre como parceira. Use um paciente que não tenha atendimento ativo com ela para testar que o prontuário não abre. No Swagger, confirme `404` em `GET /api/v1/patients/{patientId}/evolutions` para esse paciente e `403` em `GET /api/v1/finance` usando apenas as contas fictícias. Para paciente em seu escopo, a parceira só pode vincular uma evolução às próprias sessões não canceladas.
6. Em uma tela de 360 px e com o tamanho de texto ampliado, verifique se o cartão da agenda mostra horário, nome e status sem cortar informações. Faça o ensaio no Next.js, não no protótipo estático.

Os testes de integração exercitam a API sobre o PostgreSQL isolado, incluindo a recusa de vínculos inválidos e a leitura após reiniciar a aplicação. A execução do roteiro no navegador complementa esses testes. WhatsApp, exportação PDF e financeiro completo ficam fora da entrega.
