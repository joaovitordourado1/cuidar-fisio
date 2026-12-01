# Auditoria funcional — referência para estabilização

Auditoria inicial feita por inspeção de código, testes unitários existentes e ensaios isolados; não equivale a validação visual completa ou teste de integração. A numeração é mantida para rastreabilidade. O progresso e as evidências de correção ficam em `progresso-implementacao.md`.

1. Recarregar em Configurações substitui sessões da API por dados fictícios, mantendo conexão.
2. Financeiro conectado apresenta lançamentos fictícios e valores presumidos dos pacientes.
3. Sessão expira após 15 minutos sem tratamento apropriado na interface.
4. Trocar administradora por parceira pode manter filtro oculto e esvaziar a agenda.
5. Falha de relatório pode produzir totais calculados a partir de sessões incompletas, sem aviso.
6. Relatórios podem manter dados da conta anterior durante troca ou falha de consulta.
7. É possível marcar atendimento futuro como realizado.
8. Pacote esgotado impede registrar presença e não há fluxo de reassociação.
9. Gravação bem-sucedida seguida por falha na atualização pode ser reportada como falha de gravação.
10. Avaliação padrão demonstrativa inventa dados e respostas clínicas.
11. Evolução rápida demonstrativa inventa conduta e resposta clínica.
12. Trocar aba descarta texto clínico não salvo.
13. Trocar modelo de avaliação descarta campos específicos.
14. Avaliação e evolução aceitam datas futuras.
15. Seletor de evolução limita-se a 50 sessões e pode ocultar sessões antigas.
16. Seletor de evolução não informa profissional nem status e inclui faltas/confirmadas.
17. Histórico de evolução não apresenta a sessão vinculada.
18. Avaliação exige campo específico sem explicitar previamente.
19. Histórico exibe queixa, história e objetivos sem rótulos.
20. Falha em uma das consultas impede carregar todo o prontuário.
21. Histórico de todos os registros usa apenas sessões carregadas da semana/filtro da agenda.
22. Ficha apresenta apenas primeiro pacote, sem consulta aos demais.
23. Novo agendamento seleciona paciente, profissional e pacote automaticamente, inclusive esgotado.
24. Grade posiciona incorretamente sessões fora de 08h–20h.
25. Agenda semanal conta segunda a sexta enquanto relatório conta até domingo.
26. Lista indica ausência de responsável apesar de poder existir no cadastro.
27. Mensagem específica de CPF duplicado é substituída por erro genérico.
28. Demonstração aceita quantidade inválida de sessões no pacote.
29. Presença em demonstração não atualiza consumo do pacote.
30. Respostas de agenda fora de ordem podem sobrescrever filtros mais recentes.
31. Diálogos descartam alterações sem aviso e podem fechar durante gravação.
32. Há rótulos de formulário não associados e falta gerenciamento de foco em diálogos.
33. Identificação do modo de conexão fica oculta no celular.
34. Restauração da demonstração restaura apenas parte dos dados.
35. Impressão de atestado usa somente a página carregada e pode ocorrer durante carregamento.

Lacunas adicionais: retificação clínica auditável; avaliação estruturada e comparação; fechamento de atendimento com pendências de evolução; financeiro operacional manual.
