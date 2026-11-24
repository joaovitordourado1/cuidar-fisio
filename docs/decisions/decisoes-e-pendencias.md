# Decisões e pendências

## ADR 001 — Monólito modular

**Estado:** adotado para a Demo Web II. **Contexto:** a dupla desenvolverá módulos em paralelo. **Decisão:** manter o frontend separado de uma API NestJS modular, usando PostgreSQL e Prisma. **Consequência:** um backend e um banco, com contrato compartilhado; reavaliar conforme as necessidades reais.

## ADR 002 — Segurança no servidor

**Estado:** proposto. **Contexto:** dados clínicos e restrição financeira da parceira. **Decisão:** autenticar e autorizar cada operação no servidor; limitar as informações retornadas e registrar alterações clínicas relevantes. **Consequência:** a interface reforça a experiência, mas não é a única proteção. O mecanismo de autenticação ainda será escolhido.

## ADR 003 — Documentação primeiro

**Estado:** encerrado. O repositório começou pela documentação; agora inclui protótipo e base executável da API com banco e migração. CI, autenticação e integrações ainda precisam ser implementados.

## Pendências para confirmar com a operação

- Alterações de uma ocorrência, de ocorrências futuras ou da série inteira; efeitos sobre histórico e conflitos.
- Se a avaliação inicial conta como sessão de pacote e como se relaciona ao atendimento.
- Critérios para falta sem aviso, prazo de aviso, registro, cobrança e correções; desmarcações prévias não consomem sessão conforme RN02.
- Se confirmações por WhatsApp serão manuais ou automáticas e como respostas são registradas.
- Base de cálculo dos percentuais da titular e da parceira, competência, ajustes e tratamento de pagamentos parciais.
- Definição de receita prevista, efetivamente recebida e saldo pendente; como vincular pagamentos a pacotes, atendimentos e repasses.
- Se pacotes podem ter múltiplos pagamentos, além das condições da RN03.
- Se haverá integração Pix ou apenas registro manual do meio de pagamento.
- Se haverá integração com o Ágil, dados disponíveis e autorização necessária.
- Cancelamento, reembolso, estorno e ajustes financeiros.
- Critérios de autorização clínica da parceira; período e evidência de acesso permitido.
- Idade e condições para exigir responsável no cadastro; validação de dados cadastrais.
- Política de retenção, correção, exclusão e auditoria clínica, com validação profissional e jurídica.
- Provedor, consentimento e tratamento de áudio para transcrição; prazos de retenção.
- Canais de uso e requisitos acadêmicos específicos do professor, incluindo entregáveis e prazo.

Nenhuma pendência deve ser tratada como regra aprovada até sua confirmação.
