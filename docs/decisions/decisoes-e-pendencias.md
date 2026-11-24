# Decisões e pendências

## ADR 001 — Monólito modular

**Estado:** adotado para a Demo Web II. **Contexto:** dupla de backend trabalhando em paralelo com um protótipo de interface já funcional. **Decisão:** manter duas aplicações separadas no mesmo repositório: frontend React com Next.js e backend NestJS em TypeScript, organizado como monólito modular e exposto via API REST. Usar npm nos dois projetos. **Consequência:** o frontend consome contratos HTTP e não acessa o banco; só o NestJS aplica as regras de negócio e acessa PostgreSQL via Prisma. O protótipo em HTML, CSS e JavaScript é referência para a futura implementação do frontend. A [TECH-01](https://github.com/joaovitordourado1/cuidar-fisio/issues/1) define contratos e ambiente; a stack já está decidida.

## ADR 002 — Segurança no servidor

**Estado:** adotado para a base de acesso. **Contexto:** dados clínicos e restrição financeira da parceira. **Decisão:** autenticar e autorizar cada operação no servidor; usar sessão com token Bearer opaco e hash armazenado no banco, permitindo invalidação. As rotas privadas exigem perfis explícitos; o financeiro é restrito à administradora. **Consequência:** a interface não é a proteção de acesso. Regras clínicas por registro e auditoria continuam pendentes para seus módulos.

## ADR 003 — Documentação primeiro

**Estado:** histórico da fase inicial. O repositório agora inclui um protótipo executável, além de uma base NestJS e PostgreSQL com migração e seed fictício. Os módulos de negócio e as integrações ainda serão implementados.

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
- Critérios de autorização da parceira para evoluções e outros registros clínicos; para avaliações nesta fase, é exigido ao menos um atendimento próprio não cancelado com o paciente.
- Validação profissional dos campos demonstrativos dos modelos de avaliação respiratória e motora.
- Forma de comprovação e demais condições do responsável no cadastro infantil; nesta entrega, o nome é obrigatório para menores de 18 anos.
- Política de retenção, correção, exclusão e auditoria clínica, com validação profissional e jurídica.
- Provedor, consentimento e tratamento de áudio para transcrição; prazos de retenção.
- Canais de uso e requisitos acadêmicos específicos do professor, incluindo entregáveis e prazo.

Nenhuma pendência deve ser tratada como regra aprovada até sua confirmação.
