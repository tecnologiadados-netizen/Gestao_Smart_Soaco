/**
 * Verifica se o acesso master (login admin) existe e se a senha confere.
 * Se não conferir, redefine a senha.
 * Execute na pasta backend: npx tsx scripts/verificar-e-corrigir-master.ts
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const usuario = await prisma.usuario.findUnique({ where: { login: 'admin' } });
  if (!usuario) {
    console.log('Usuário admin NÃO existe no banco. Execute: npx prisma db seed');
    process.exit(1);
  }
  console.log('Acesso master encontrado (id=%s, login=admin)', usuario.id);
  const senhaOk = await bcrypt.compare('admin123456', usuario.senhaHash);
  if (senhaOk) {
    console.log('Senha do acesso master está correta.');
    return;
  }
  console.log('Senha no banco não confere. Redefinindo...');
  const novoHash = await bcrypt.hash('admin123456', 10);
  await prisma.usuario.update({
    where: { login: 'admin' },
    data: { senhaHash: novoHash, grupoId: usuario.grupoId },
  });
  console.log('Senha do acesso master redefinida. Tente fazer login novamente.');
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
