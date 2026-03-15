/**
 * setup.js — Script de configuración inicial completa
 * Crea la BD, ejecuta el schema SQL y genera contraseñas válidas
 *
 * Uso: cd backend && node setup.js
 */

require('dotenv').config();
const { Pool } = require('pg');
const bcrypt   = require('bcryptjs');
const fs       = require('fs');
const path     = require('path');

// ── Conexión sin especificar BD (para crearla si no existe) ──
async function crearBD() {
  const poolAdmin = new Pool({
    host:     process.env.DB_HOST     || 'localhost',
    port:     +process.env.DB_PORT    || 5432,
    database: 'postgres',                            // conectar a postgres primero
    user:     process.env.DB_USER     || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });

  const dbName = process.env.DB_NAME || 'agroservicio_triunfo';
  try {
    const { rows } = await poolAdmin.query(
      `SELECT 1 FROM pg_database WHERE datname = $1`, [dbName]
    );
    if (!rows.length) {
      await poolAdmin.query(`CREATE DATABASE ${dbName}`);
      console.log(`✅ Base de datos '${dbName}' creada`);
    } else {
      console.log(`✅ Base de datos '${dbName}' ya existe`);
    }
  } finally {
    await poolAdmin.end();
  }
}

// ── Ejecutar schema SQL ───────────────────────────────────────
async function ejecutarSchema(pool) {
  const schemaPath = path.join(__dirname, 'src', 'db', 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.error('❌ No se encontró src/db/schema.sql');
    return false;
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');
  try {
    await pool.query(sql);
    console.log('✅ Schema SQL ejecutado (tablas, índices y datos base creados)');
    return true;
  } catch (e) {
    // Ignorar errores de "ya existe" — son normales en re-ejecuciones
    if (e.message.includes('already exists') || e.message.includes('ya existe')) {
      console.log('✅ Schema ya estaba aplicado (objetos existentes ignorados)');
      return true;
    }
    console.error('⚠️  Error en schema:', e.message);
    return false;
  }
}

// ── Crear/actualizar usuarios con hashes correctos ────────────
async function crearUsuarios(pool) {
  const USUARIOS = [
    { nombre: 'Carlos Triunfo Admin',   username: 'admin',      email: 'admin@agrotriunfo.gt',      password: 'Admin2026!', rol: 'admin'      },
    { nombre: 'Ana García Supervisora', username: 'supervisor', email: 'supervisor@agrotriunfo.gt', password: 'Admin2026!', rol: 'supervisor' },
    { nombre: 'José Ventas',            username: 'vendedor',   email: 'vendedor@agrotriunfo.gt',   password: 'Admin2026!', rol: 'vendedor'   },
    { nombre: 'María Bodega',           username: 'bodeguero',  email: 'bodega@agrotriunfo.gt',     password: 'Admin2026!', rol: 'bodeguero'  },
  ];

  for (const u of USUARIOS) {
    const hash = await bcrypt.hash(u.password, 12);
    await pool.query(`
      INSERT INTO usuarios (nombre, username, email, password_hash, rol, activo)
      VALUES ($1,$2,$3,$4,$5,true)
      ON CONFLICT (username) DO UPDATE
        SET password_hash = EXCLUDED.password_hash,
            nombre        = EXCLUDED.nombre,
            email         = EXCLUDED.email,
            rol           = EXCLUDED.rol,
            activo        = true,
            updated_at    = NOW()
    `, [u.nombre, u.username, u.email, hash, u.rol]);
    console.log(`  ✅ ${u.username.padEnd(12)} → contraseña: ${u.password}`);
  }
}

// ── Verificar datos seed ─────────────────────────────────────
async function verificarSeed(pool) {
  const tablas = [
    'categorias', 'sucursales', 'productos',
    'inventario', 'clientes',  'proveedores', 'configuracion'
  ];
  console.log('\n📊 Conteo de datos iniciales:');
  for (const t of tablas) {
    try {
      const { rows } = await pool.query(`SELECT COUNT(*) n FROM ${t}`);
      console.log(`  ${t.padEnd(15)} → ${rows[0].n} registros`);
    } catch { /* tabla puede no existir aún */ }
  }
}

// ── MAIN ─────────────────────────────────────────────────────
async function main() {
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║  Agroservicio El Triunfo — Setup       ║');
  console.log('╚════════════════════════════════════════╝\n');

  // 1. Crear BD si no existe
  console.log('📦 Paso 1: Verificando base de datos...');
  try {
    await crearBD();
  } catch (e) {
    console.error('❌ Error creando BD:', e.message);
    console.log('\nAsegúrate de que:');
    console.log('  1. PostgreSQL esté corriendo');
    console.log('  2. Tu archivo .env tenga DB_PASSWORD correcta');
    console.log('  3. El usuario postgres tenga permisos para crear BDs');
    process.exit(1);
  }

  // 2. Conectar a la BD del proyecto
  const pool = new Pool({
    host:     process.env.DB_HOST     || 'localhost',
    port:     +process.env.DB_PORT    || 5432,
    database: process.env.DB_NAME     || 'agroservicio_triunfo',
    user:     process.env.DB_USER     || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });

  try {
    await pool.query('SELECT 1');
    console.log(`✅ Conectado a '${process.env.DB_NAME || 'agroservicio_triunfo'}'\n`);
  } catch (e) {
    console.error('❌ No se pudo conectar:', e.message);
    process.exit(1);
  }

  // 3. Ejecutar schema
  console.log('🗄️  Paso 2: Aplicando schema SQL...');
  await ejecutarSchema(pool);

  // 4. Crear usuarios con hashes correctos
  console.log('\n👤 Paso 3: Creando usuarios con contraseñas...');
  await crearUsuarios(pool);

  // 5. Verificar seed
  await verificarSeed(pool);

  // 6. Resumen final
  console.log('\n╔════════════════════════════════════════════════════╗');
  console.log('║  ✅ SETUP COMPLETADO                               ║');
  console.log('╠════════════════════════════════════════════════════╣');
  console.log('║  Inicia el servidor:  npm run dev                  ║');
  console.log('║  URL API:             http://localhost:3000        ║');
  console.log('╠════════════════════════════════════════════════════╣');
  console.log('║  CREDENCIALES DE ACCESO:                          ║');
  console.log('║  admin      / Admin2026!  (Administrador)         ║');
  console.log('║  supervisor / Admin2026!  (Supervisor)            ║');
  console.log('║  vendedor   / Admin2026!  (Vendedor)              ║');
  console.log('║  bodeguero  / Admin2026!  (Bodeguero)             ║');
  console.log('╚════════════════════════════════════════════════════╝\n');

  await pool.end();
}

main().catch(e => { console.error('Error fatal:', e.message); process.exit(1); });
