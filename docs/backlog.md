# Backlog técnico proposto

Ordem indicativa, sujeita à validação com a profissional e ao calendário acadêmico. Cada etapa deve incluir implementação, autorização quando pertinente, testes significativos e documentação; nenhum item foi implementado.

1. **Autenticação e permissões:** escolher mecanismo, proteger sessões, diferenciar administradora e parceira e testar o bloqueio de dados financeiros no servidor.
2. **Profissionais e pacientes:** cadastrar profissionais e pacientes, incluindo responsável quando aplicável; validar dados e permissões.
3. **Agenda e recorrências:** criar, consultar, reagendar e cancelar; proteger contra conflitos concorrentes e confirmar como as séries são alteradas.
4. **Presença e pacotes:** registrar status e histórico; distinguir atendimento realizado de falta que consome sessão; confirmar política de pacotes.
5. **Avaliações e prontuários:** registrar avaliação e evolução vinculada a atendimento, com controles de acesso e rastreabilidade.
6. **Financeiro:** definir conceitos e regras, registrar pagamentos e repasses, apurar saldo e fechamento sem duplicar receita.
7. **Relatórios:** disponibilizar informações por período com controle por perfil e avaliar exportação em PDF.
8. **Integrações externas:** avaliar WhatsApp, transcrição e eventual integração com Ágil ou Pix depois da validação de necessidade, custos e privacidade.

## Primeiro recorte funcional

Entregar a base de acesso e cadastros necessária para agenda e frequência antes de expandir o sistema. A modelagem dos demais módulos orienta a base, mas sua implementação acontece depois.
