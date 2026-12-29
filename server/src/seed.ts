import bcrypt from 'bcryptjs';
import prisma from './prisma';

async function seed() {
  console.log('Seeding database...');

  const calidades = [
    { nombre: 'Primera calidad', requiere_limpieza: false, precio_venta_jaba: 120, dias_conservacion_min: 30, dias_conservacion_max: 30 },
    { nombre: 'Cuarta calidad', requiere_limpieza: true, precio_venta_jaba: 70, dias_conservacion_min: 21, dias_conservacion_max: 30 },
  ];

  for (const c of calidades) {
    await prisma.calidad.upsert({
      where: { nombre: c.nombre },
      update: c,
      create: c,
    });
  }

  await prisma.configuracion.upsert({
    where: { id: 1 },
    update: { huevos_por_jaba: 360 },
    create: { huevos_por_jaba: 360 },
  });

  // Crear usuario administrador inicial si la tabla está vacía o no existe ADMIN
  const adminCount = await prisma.usuario.count({
    where: { rol: { in: ['ADMIN', 'admin'] } },
  });

  if (adminCount === 0) {
    const adminUsername = process.env.OWNER_USERNAME || 'admin';
    const adminEmail = (process.env.ADMIN_EMAIL || 'fvasquezperez998@gmail.com').trim().toLowerCase();
    const initialPassword = process.env.OWNER_PASSWORD || 'admin123';
    const hashedPassword = await bcrypt.hash(initialPassword, 10);

    await prisma.usuario.upsert({
      where: { email: adminEmail },
      update: {
        nombre: adminUsername,
        password: hashedPassword,
        rol: 'ADMIN',
      },
      create: {
        nombre: adminUsername,
        email: adminEmail,
        password: hashedPassword,
        rol: 'ADMIN',
      },
    });
    console.log(`Initial ADMIN user created (${adminUsername} / ${adminEmail}).`);
  }

  console.log('Seed completed');
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
