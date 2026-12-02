-- Adiciona suporte a autenticação por nome de usuário (username) único em Account.
ALTER TABLE "Account" ADD COLUMN "username" TEXT;

-- Preenche automaticamente registros existentes a partir do prefixo do e-mail,
-- garantindo unicidade caso dois e-mails compartilhem o mesmo prefixo.
WITH base AS (
  SELECT
    "id",
    LOWER(REGEXP_REPLACE(SPLIT_PART("email", '@', 1), '[^a-zA-Z0-9._-]', '', 'g')) AS candidate,
    ROW_NUMBER() OVER (
      PARTITION BY LOWER(REGEXP_REPLACE(SPLIT_PART("email", '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
      ORDER BY "id"
    ) AS rn
  FROM "Account"
)
UPDATE "Account" AS a
SET "username" = CASE
  WHEN b.candidate = '' THEN 'user_' || SUBSTRING(REPLACE(a."id"::text, '-', '') FROM 1 FOR 8)
  WHEN b.rn = 1 THEN b.candidate
  ELSE b.candidate || '_' || b.rn::text
END
FROM base AS b
WHERE a."id" = b."id"
  AND a."username" IS NULL;

ALTER TABLE "Account" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "Account" ALTER COLUMN "email" DROP NOT NULL;

CREATE UNIQUE INDEX "Account_username_key" ON "Account"("username");
