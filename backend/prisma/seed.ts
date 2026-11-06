import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  // Companies
  const companies = [
    { code: 'ALPHA1', name: 'Alpha 1' },
    { code: 'ALPHA2', name: 'Alpha 2' },
    { code: 'OMEGA',  name: 'Omega'   },
    { code: 'SIRIYO', name: 'Siriyo'  },
    { code: 'COMP5',  name: 'Company 5' },
    { code: 'COMP6',  name: 'Company 6' },
    { code: 'COMP7',  name: 'Company 7' },
  ];
  for (const c of companies) {
    await prisma.company.upsert({
      where: { code: c.code },
      update: {},
      create: c,
    });
  }

  // Roles
  const roles = ['superadmin', 'admin', 'user', 'viewer'];
  for (const name of roles) {
    await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  // Superadmin user
  const superRole = await prisma.role.findUniqueOrThrow({ where: { name: 'superadmin' } });
  const adminPassword = process.env.SATH_ADMIN_PASSWORD;

  if (!adminPassword) {
    throw new Error('SATH_ADMIN_PASSWORD environment variable is required');
  }

  const passwordhash = await argon2.hash(adminpassword);
  await prisma.user.upsert({
    where: { username: 'sathadmin' },
    update: {},
    create: {
      username: 'sathadmin',
      passwordHash,
      displayName: 'Sath Admin',
      roleId: superRole.id,
    },
  });

  // Settings
  await prisma.appSetting.upsert({
    where: { key: 'default_packing_charge' },
    update: {},
    create: { key: 'default_packing_charge', value: '50.00' },
  });
  await prisma.appSetting.upsert({
    where: { key: 'currency' },
    update: {},
    create: { key: 'currency', value: 'LKR' },
  });

  console.log('✅ Seed complete');
  console.log('   Username: sathadmin');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
