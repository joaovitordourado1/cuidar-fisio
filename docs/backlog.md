# Backlog técnico proposto

Ordem indicativa, sujeita à validação com a profissional e ao calendário acadêmico. Cada etapa deve incluir implementação, autorização quando pertinente, testes significativos e documentação. A base de acesso, cadastro de pacientes e avaliações já está implementada; o frontend ainda não está integrado.

1. **Autenticação e permissões:** sessões e diferenciação dos perfis estão implementadas; manter o bloqueio financeiro e revisar controles conforme novos módulos forem criados.
2. **Profissionais e pacientes:** cadastro de pacientes e validações estão implementados; gestão de profissionais ainda depende de implementação.
3. **Agenda e recorrências:** criar, consultar, reagendar e cancelar; proteger contra conflitos concorrentes e confirmar como as séries são alteradas.
4. **Presença e pacotes:** registrar status e histórico; distinguir atendimento realizado de falta que consome sessão; confirmar política de pacotes.
5. **Avaliações e prontuários:** avaliações demonstrativas e seu histórico estão implementados com autoria e controle de acesso; evoluções, edição e regras de vínculo com atendimento seguem pendentes.
6. **Financeiro:** definir conceitos e regras, registrar pagamentos e repasses, apurar saldo e fechamento sem duplicar receita.
7. **Relatórios:** disponibilizar informações por período com controle por perfil e avaliar exportação em PDF.
8. **Integrações externas:** avaliar WhatsApp, transcrição e eventual integração com Ágil ou Pix depois da validação de necessidade, custos e privacidade.

## Primeiro recorte funcional

Entregar a base de acesso e cadastros necessária para agenda e frequência antes de expandir o sistema. A modelagem dos demais módulos orienta a base, mas sua implementação acontece depois.
