
/**
 * manage-users.js — CRUD interactivo de usuarios desde terminal
 * Uso: node manage-users.js
 *
 * Permite: listar, crear, editar, cambiar contraseña y desactivar usuarios
 * sin necesidad de levantar el servidor.
 */

require('dotenv').config();
const { Pool }    = require('pg');
const bcrypt      = require('bcryptjs');
const readline    = require('readline');

// ── Pool de conexión ─────────────────────────────────────────
const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     +process.env.DB_PORT    || 5432,
  database: process.env.DB_NAME     || 'agroservicio_triunfo',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

// ── Helper para leer input del usuario ───────────────────────
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function preguntar(texto, oculto = false) {
  return new Promise(resolve => {
    if (oculto && process.stdout.isTTY) {
      // Ocultar contraseña en TTY
      process.stdout.write(texto);
      process.stdin.setRawMode(true);
      let input = '';
      process.stdin.resume();
      process.stdin.setEncoding('utf8');
      const handler = (ch) => {
        ch = ch.toString();
        if (ch === '
' || ch === '' || ch === '') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', handler);
          process.stdout.write('
');
          resolve(input);
        } else if (ch === '') {
          process.exit();
        } else if (ch === '') {
          input = input.slice(0, -1);
        } else {
          input += ch;
        }
      };
      process.stdin.on('data', handler);
    } else {
      rl.question(texto, resolve);
    }
  });
}

function limpiarPantalla() {
  process.stdout.write('c');
}

function linea(char = '─', largo = 56) {
  return char.repeat(largo);
}

function encabezado(titulo) {
  console.log('
' + linea('═'));
  console.log(`  🌱 AGROSERVICIO EL TRIUNFO — ${titulo}`);
  console.log(linea('═'));
}

// ── LISTAR usuarios ──────────────────────────────────────────
async function listarUsuarios() {
  limpiarPantalla();
  encabezado('LISTA DE USUARIOS');

  const { rows } = await pool.query(`
    SELECT id, nombre, username, email, rol, activo,
           TO_CHAR(ultimo_acceso, 'DD/MM/YY HH24:MI') ultimo_acceso
    FROM usuarios
    ORDER BY activo DESC, nombre ASC
  `);

  if (!rows.length) {
    console.log('
  ⚠️  No hay usuarios registrados.
');
    return;
  }

  console.log(`
  ${'ID'.padEnd(4)} ${'USUARIO'.padEnd(13)} ${'NOMBRE'.padEnd(22)} ${'ROL'.padEnd(12)} ${'ACTIVO'.padEnd(7)} ÚLTIMO ACCESO`);
  console.log('  ' + linea('─', 75));

  rows.forEach(u => {
    const estado = u.activo ? '✅' : '❌';
    const acceso = u.ultimo_acceso || 'Nunca';
    console.log(
      `  ${String(u.id).padEnd(4)} ${u.username.padEnd(13)} ${u.nombre.substring(0,21).padEnd(22)} ${u.rol.padEnd(12)} ${estado.padEnd(7)} ${acceso}`
    );
  });

  console.log(`
  Total: ${rows.length} usuario(s)
`);
}

// ── CREAR usuario ────────────────────────────────────────────
async function crearUsuario() {
  limpiarPantalla();
  encabezado('CREAR NUEVO USUARIO');
  console.log('  (Deja en blanco para cancelar)
');

  const nombre = await preguntar('  Nombre completo : ');
  if (!nombre.trim()) return console.log('
  ⚠️  Cancelado.
');

  const username = await preguntar('  Username        : ');
  if (!username.trim()) return console.log('
  ⚠️  Cancelado.
');

  const email = await preguntar('  Email           : ');

  console.log('
  Roles disponibles: admin | supervisor | vendedor | bodeguero');
  const rol = (await preguntar('  Rol             : ')).trim() || 'vendedor';

  const password = await preguntar('  Contraseña      : ', true);
  if (!password.trim()) return console.log('
  ⚠️  Cancelado.
');

  const confirmar = await preguntar('  Confirmar pass  : ', true);
  if (password !== confirmar) return console.log('
  ❌ Las contraseñas no coinciden.
');

  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(`
      INSERT INTO usuarios (nombre, username, email, password_hash, rol, activo)
      VALUES ($1, $2, $3, $4, $5, true)
      RETURNING id, username, nombre, rol
    `, [nombre.trim(), username.trim(), email.trim() || null, hash, rol]);

    console.log(`
  ✅ Usuario creado exitosamente:`);
    console.log(`     ID: ${rows[0].id}  |  ${rows[0].username}  |  ${rows[0].nombre}  |  ${rows[0].rol}
`);
  } catch (e) {
    if (e.code === '23505') console.log('
  ❌ El username ya existe. Elige otro.
');
    else console.log('
  ❌ Error:', e.message, '
');
  }
}

// ── EDITAR usuario ───────────────────────────────────────────
async function editarUsuario() {
  limpiarPantalla();
  encabezado('EDITAR USUARIO');

  await listarUsuarios();

  const idStr = await preguntar('  ID del usuario a editar (0 para cancelar): ');
  const id = parseInt(idStr);
  if (!id) return;

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE id=$1', [id]);
  if (!rows.length) return console.log('
  ❌ Usuario no encontrado.
');

  const u = rows[0];
  console.log(`
  Editando: ${u.nombre} (${u.username})`);
  console.log('  Presiona ENTER para mantener el valor actual.
');

  const nombre   = (await preguntar(`  Nombre [${u.nombre}]: `)).trim()   || u.nombre;
  const email    = (await preguntar(`  Email  [${u.email || ''}]: `)).trim() || u.email;
  console.log('  Roles: admin | supervisor | vendedor | bodeguero');
  const rol      = (await preguntar(`  Rol    [${u.rol}]: `)).trim()      || u.rol;
  const activoStr = (await preguntar(`  Activo [${u.activo ? 'si' : 'no'}] (si/no): `)).trim().toLowerCase();
  const activo   = activoStr === '' ? u.activo : activoStr === 'si';

  await pool.query(`
    UPDATE usuarios SET nombre=$1, email=$2, rol=$3, activo=$4, updated_at=NOW()
    WHERE id=$5
  `, [nombre, email, rol, activo, id]);

  console.log(`
  ✅ Usuario #${id} actualizado correctamente.
`);
}

// ── CAMBIAR CONTRASEÑA ───────────────────────────────────────
async function cambiarPassword() {
  limpiarPantalla();
  encabezado('CAMBIAR CONTRASEÑA');

  await listarUsuarios();

  const idStr = await preguntar('  ID del usuario (0 para cancelar): ');
  const id = parseInt(idStr);
  if (!id) return;

  const { rows } = await pool.query('SELECT id, username, nombre FROM usuarios WHERE id=$1', [id]);
  if (!rows.length) return console.log('
  ❌ Usuario no encontrado.
');

  console.log(`
  Usuario: ${rows[0].nombre} (${rows[0].username})
`);

  const password  = await preguntar('  Nueva contraseña : ', true);
  if (!password.trim()) return console.log('
  ⚠️  Cancelado.
');

  const confirmar = await preguntar('  Confirmar        : ', true);
  if (password !== confirmar) return console.log('
  ❌ Las contraseñas no coinciden.
');

  const hash = await bcrypt.hash(password, 12);
  await pool.query('UPDATE usuarios SET password_hash=$1, updated_at=NOW() WHERE id=$2', [hash, id]);

  console.log(`
  ✅ Contraseña de '${rows[0].username}' actualizada.
`);
}

// ── DESACTIVAR / REACTIVAR usuario ──────────────────────────
async function toggleUsuario() {
  limpiarPantalla();
  encabezado('ACTIVAR / DESACTIVAR USUARIO');

  await listarUsuarios();

  const idStr = await preguntar('  ID del usuario (0 para cancelar): ');
  const id = parseInt(idStr);
  if (!id) return;

  const { rows } = await pool.query('SELECT id, username, nombre, activo FROM usuarios WHERE id=$1', [id]);
  if (!rows.length) return console.log('
  ❌ Usuario no encontrado.
');

  const u = rows[0];
  const nuevoEstado = !u.activo;
  const accion = nuevoEstado ? 'ACTIVAR' : 'DESACTIVAR';

  const conf = (await preguntar(`
  ¿Confirmas ${accion} a '${u.username}'? (si/no): `)).toLowerCase();
  if (conf !== 'si') return console.log('
  ⚠️  Cancelado.
');

  await pool.query('UPDATE usuarios SET activo=$1, updated_at=NOW() WHERE id=$2', [nuevoEstado, id]);
  console.log(`
  ✅ Usuario '${u.username}' ${nuevoEstado ? '✅ activado' : '❌ desactivado'}.
`);
}

// ── ELIMINAR usuario (hard delete) ──────────────────────────
async function eliminarUsuario() {
  limpiarPantalla();
  encabezado('ELIMINAR USUARIO PERMANENTEMENTE');
  console.log('  ⚠️  Esta acción NO se puede deshacer.
');

  await listarUsuarios();

  const idStr = await preguntar('  ID del usuario a eliminar (0 para cancelar): ');
  const id = parseInt(idStr);
  if (!id) return;

  const { rows } = await pool.query('SELECT id, username, nombre FROM usuarios WHERE id=$1', [id]);
  if (!rows.length) return console.log('
  ❌ Usuario no encontrado.
');

  const conf = (await preguntar(`
  ¿Seguro que deseas ELIMINAR a '${rows[0].username}'? Escribe su username para confirmar: `)).trim();
  if (conf !== rows[0].username) return console.log('
  ⚠️  Username incorrecto. Operación cancelada.
');

  try {
    await pool.query('DELETE FROM usuarios WHERE id=$1', [id]);
    console.log(`
  ✅ Usuario '${rows[0].username}' eliminado permanentemente.
`);
  } catch (e) {
    console.log('
  ❌ No se puede eliminar: el usuario tiene registros asociados.');
    console.log('     Usa "Desactivar" en su lugar.
');
  }
}

// ── MENÚ PRINCIPAL ───────────────────────────────────────────
async function menu() {
  while (true) {
    limpiarPantalla();
    encabezado('GESTIÓN DE USUARIOS');
    console.log(`
  1. 📋  Listar todos los usuarios
  2. ➕  Crear nuevo usuario
  3. ✏️   Editar usuario (nombre, email, rol, estado)
  4. 🔑  Cambiar contraseña
  5. 🔄  Activar / Desactivar usuario
  6. 🗑️   Eliminar usuario permanentemente
  0. 🚪  Salir
`);
    const opcion = (await preguntar('  Elige una opción: ')).trim();

    switch (opcion) {
      case '1': await listarUsuarios();   await preguntar('
  Presiona ENTER para continuar...'); break;
      case '2': await crearUsuario();     await preguntar('
  Presiona ENTER para continuar...'); break;
      case '3': await editarUsuario();    await preguntar('
  Presiona ENTER para continuar...'); break;
      case '4': await cambiarPassword();  await preguntar('
  Presiona ENTER para continuar...'); break;
      case '5': await toggleUsuario();    await preguntar('
  Presiona ENTER para continuar...'); break;
      case '6': await eliminarUsuario();  await preguntar('
  Presiona ENTER para continuar...'); break;
      case '0':
        console.log('
  👋 Hasta luego.
');
        rl.close();
        await pool.end();
        process.exit(0);
      default:
        console.log('
  ⚠️  Opción inválida.
');
        await new Promise(r => setTimeout(r, 800));
    }
  }
}

// ── ARRANQUE ─────────────────────────────────────────────────
(async () => {
  try {
    await pool.query('SELECT NOW()');
  } catch (e) {
    console.error('
❌ No se pudo conectar a PostgreSQL:', e.message);
    console.error('   Verifica tu .env y que PostgreSQL esté corriendo.
');
    process.exit(1);
  }
  await menu();
})();
