/**
 * reset-password.js
 * Ejecutar ANTES de iniciar el servidor por primera vez.
 * Genera hashes bcrypt correctos e inserta/actualiza los usuarios en la BD.
 *
 * Uso:
 *   cd backend
 *   node reset-password.js
 */

require('dotenv').config();
const { Pool } = require('pg');
const bcrypt   = require('bcryptjs');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'agroservicio_triunfo',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

const USUARIOS = [
  { nombre: 'Carlos Triunfo Admin',    username: 'admin',      email: 'admin@agrotriunfo.gt',      password: 'Admin2026!', rol: 'admin'      },
  { nombre: 'Ana García Supervisora',  username: 'supervisor', email: 'supervisor@agrotriunfo.gt', password: 'Admin2026!', rol: 'supervisor' },
  { nombre: 'José Ventas',             username: 'vendedor',   email: 'vendedor@agrotriunfo.gt',   password: 'Admin2026!', rol: 'vendedor'   },
  { nombre: 'María Bodega',            username: 'bodeguero',  email: 'bodega@agrotriunfo.gt',     password: 'Admin2026!', rol: 'bodeguero'  },
];

async function main() {
  console.log('\n🔑 Agroservicio El Triunfo — Reset de Contraseñas\n');

  try {
    // Verificar conexión
    await pool.query('SELECT NOW()');
    console.log('✅ Conexión a PostgreSQL exitosa\n');
  } catch (e) {
    console.error('❌ No se pudo conectar a PostgreSQL:', e.message);
    console.error('\nVerifica tu archivo .env y que PostgreSQL esté corriendo.');
    process.exit(1);
  }

  for (const u of USUARIOS) {
    const hash = await bcrypt.hash(u.password, 12);

    // UPSERT: si ya existe el usuario, actualiza su hash. Si no, lo inserta.
    await pool.query(`
      INSERT INTO usuarios (nombre, username, email, password_hash, rol, activo)
      VALUES ($1, $2, $3, $4, $5, true)
      ON CONFLICT (username) DO UPDATE
        SET nombre        = EXCLUDED.nombre,
            email         = EXCLUDED.email,
            password_hash = EXCLUDED.password_hash,
            rol           = EXCLUDED.rol,
            activo        = true,
            updated_at    = NOW()
    `, [u.nombre, u.username, u.email, hash, u.rol]);

    console.log(`✅ Usuario creado/actualizado: ${u.username} (${u.rol})`);
  }

  console.log('\n📋 Credenciales de acceso:');
  console.log('┌─────────────┬─────────────┬───────────────┐');
  console.log('│ Usuario     │ Contraseña  │ Rol           │');
  console.log('├─────────────┼─────────────┼───────────────┤');
  USUARIOS.forEach(u => {
    const user = u.username.padEnd(11);
    const pass = u.password.padEnd(11);
    const rol  = u.rol.padEnd(13);
    console.log(`│ ${user} │ ${pass} │ ${rol} │`);
  });
  console.log('└─────────────┴─────────────┴───────────────┘');

  console.log('\n✅ ¡Listo! Ahora puedes iniciar el servidor con: npm run dev\n');
  await pool.end();
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
