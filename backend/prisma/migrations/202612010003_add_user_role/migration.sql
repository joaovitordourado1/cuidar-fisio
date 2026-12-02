-- Adiciona o papel USER (fisioterapeuta responsável pela clínica) ao enum Role.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'USER';
