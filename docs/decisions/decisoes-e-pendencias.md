# Decisões e pendências

## ADR 001 — Monólito modular

**Estado:** adotado para a Demo Web II. **Contexto:** dupla de backend trabalhando em paralelo com um protótipo de interface já funcional. **Decisão:** manter duas aplicações separadas no mesmo repositório: frontend React com Next.js e backend NestJS em TypeScript, organizado como monólito modular e exposto via API REST. Usar npm nos dois projetos. **Consequência:** o frontend consome contratos HTTP e não acessa o banco; só o NestJS aplica as regras de negócio e acessa PostgreSQL via Prisma. O protótipo em HTML, CSS e JavaScript é referência separada do frontend Next.js implementado. A [TECH-01](https://github.com/joaovitordourado1/cuidar-fisio/issues/1) define contratos e ambiente; a stack já está decidida.

## ADR 002 — Segurança no servidor

**Estado:** adotado para a base de acesso. **Contexto:** dados clínicos e restrição financeira da parceira. **Decisão:** autenticar e autorizar cada operação no servidor; usar sessão com token Bearer opaco e hash armazenado no banco, permitindo invalidação. As rotas privadas exigem perfis explícitos; o financeiro é restrito à administradora. **Consequência:** a interface não é a proteção de acesso. Regras clínicas por registro e auditoria continuam pendentes para seus módulos.

## ADR 003 — Documentação primeiro

**Estado:** histórico da fase inicial. O repositório agora inclui um protótipo executável, além de uma base NestJS e PostgreSQL com migração e seed fictício. A aplicação integrada já existe parcialmente; consulte o plano de implementação para o trabalho pendente.

## Pendências para confirmar com a operação

- Alterações de uma ocorrência, de ocorrências futuras ou da série inteira; efeitos sobre histórico e conflitos.
- Se a avaliação inicial conta como sessão de pacote e como se relaciona ao atendimento.
- Critérios para falta sem aviso, prazo de aviso, registro, cobrança e correções; desmarcações prévias não consomem sessão conforme RN02.
- Se confirmações por WhatsApp serão manuais ou automáticas e como respostas são registradas.
- Base de cálculo dos percentuais da titular e da parceira permanece pendente; o plano prevê pagamentos manuais sem comissão automática.
- Detalhes operacionais adicionais de conciliação financeira além das regras aprovadas no plano.
- O plano prevê recebimentos parciais e múltiplos pagamentos para títulos.
- Pix será registrado manualmente; integração bancária não integra o plano.
- Se haverá integração com o Ágil, dados disponíveis e autorização necessária.
- Regras adicionais de cancelamento e reembolso permanecem pendentes; o plano prevê estornos auditáveis.
- Critérios adicionais de autorização clínica além dos definidos no plano e da relação profissional-paciente existente.
- Validação profissional dos campos demonstrativos dos modelos de avaliação respiratória e motora.
- Forma de comprovação e demais condições do responsável no cadastro infantil; nesta entrega, o nome é obrigatório para menores de 18 anos.
- Política de retenção e exclusão clínica com validação profissional e jurídica; o plano já define retificações auditáveis.
- Provedor, consentimento e tratamento de áudio para transcrição; prazos de retenção.
- Canais de uso e requisitos acadêmicos específicos do professor, incluindo entregáveis e prazo.

Nenhuma pendência deve ser tratada como regra aprovada até sua confirmação.
