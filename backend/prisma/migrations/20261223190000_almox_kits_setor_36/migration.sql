-- O saldo persistido pertencia ao antigo setor 29.
-- A primeira leitura do setor 36 passa a ser o novo corte/saldo inicial.
DELETE FROM "almox_kit_saldo_nomus";
DELETE FROM "config" WHERE "key" = 'almox_kits.corte_em';
