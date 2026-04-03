/**
 * install-modular-v2.js
 * Crea la estructura correcta de carpetas y archivos del backend modular.
 * 
 * ⚠️  PRIMERO elimina los .js sueltos que quedaron en la raíz
 *     (pool.js, helpers.js, dashboard.js, etc.) antes de correr esto.
 *
 * Uso: coloca este archivo en backend/ y ejecuta:
 *   node install-modular-v2.js
 */

const fs   = require('fs');
const path = require('path');
const BASE = __dirname;

function escribir(relPath, contenido) {
  const abs = path.join(BASE, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  // No sobreescribir index.js, .env, package.json, server.js ni schema.sql
  const protegidos = ['index.js','.env','package.json','server.js','setup.js','reset-password.js'];
  if (protegidos.includes(path.basename(abs)) && path.dirname(abs) === BASE) {
    console.log('  ⏭️  Saltando (protegido): ' + relPath);
    return;
  }
  fs.writeFileSync(abs, contenido, 'utf8');
  console.log('  ✅ ' + relPath);
}

// Limpiar archivos sueltos que no deben estar en raíz
const sueltos = [
  'pool.js','helpers.js','dashboard.js','categorias.js','clientes.js',
  'compras.js','configuracion.js','cuentasCobrar.js','inventario.js',
  'productos.js','proveedores.js','reportes.js','sucursales.js',
  'usuarios.js','ventas.js','auth.js', 'manage-users.js', 'install-modular.js'
];
console.log('\n🧹 Limpiando archivos sueltos de la raíz...');
sueltos.forEach(f => {
  const p = path.join(BASE, f);
  if (fs.existsSync(p)) { fs.unlinkSync(p); console.log('  🗑️  eliminado: ' + f); }
});

console.log('\n╔══════════════════════════════════════════════╗');
console.log('║  Agroservicio El Triunfo — Instalador v2    ║');
console.log('╚══════════════════════════════════════════════╝\n');
console.log('📁 Creando estructura modular correcta...\n');

escribir('db/pool.js', `
const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'agroservicio_triunfo',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: 20,
});

/** Shorthand para queries parametrizados */
const q = (sql, params) => pool.query(sql, params);

module.exports = { pool, q };
`);

escribir('middleware/auth.js', `
const jwt = require('jsonwebtoken');
const JWT  = process.env.JWT_SECRET || 'agrotriunfo_2026_secret';

/** Verifica JWT y adjunta req.user */
const auth = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token requerido' });
  try {
    req.user = jwt.verify(token, JWT);
    next();
  } catch {
    res.status(403).json({ error: 'Token inválido' });
  }
};

/** Verifica que req.user.rol sea uno de los permitidos */
const role = (...roles) => (req, res, next) =>
  roles.includes(req.user.rol)
    ? next()
    : res.status(403).json({ error: 'Sin permisos' });

module.exports = { auth, role };
`);

escribir('middleware/helpers.js', `
const { q } = require('../db/pool');

/** Respuesta de error estandarizada */
const err = (res, e, m = 'Error interno') => {
  console.error(m, e?.message);
  res.status(500).json({ error: m, detail: e?.message });
};

/** Inserta una fila en actividad_log (falla silenciosamente) */
async function logActivity(tipo, desc, entidad, entidad_id, monto, usuario_id) {
  try {
    await q(
      'INSERT INTO actividad_log (tipo,descripcion,entidad,entidad_id,monto,usuario_id) VALUES ($1,$2,$3,$4,$5,$6)',
      [tipo, desc, entidad, entidad_id, monto, usuario_id]
    );
  } catch {}
}

module.exports = { err, logActivity };
`);

escribir('routes/auth.js', `
const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { q }   = require('../db/pool');
const { auth }        = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

const JWT = process.env.JWT_SECRET || 'agrotriunfo_2026_secret';

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Credenciales requeridas' });
  try {
    const { rows } = await q(
      'SELECT * FROM usuarios WHERE username=$1 AND activo=true',
      [username]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash)))
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });

    await q('UPDATE usuarios SET ultimo_acceso=NOW() WHERE id=$1', [rows[0].id]);
    const token = jwt.sign(
      { id: rows[0].id, username: rows[0].username, nombre: rows[0].nombre, rol: rows[0].rol },
      JWT,
      { expiresIn: '10h' }
    );
    await logActivity('LOGIN', 'Inicio de sesión', 'usuarios', rows[0].id, null, rows[0].id);
    res.json({
      token,
      user: { id: rows[0].id, nombre: rows[0].nombre, username: rows[0].username, email: rows[0].email, rol: rows[0].rol },
    });
  } catch (e) { err(res, e, 'Error en autenticación'); }
});

// GET /api/auth/me
router.get('/me', auth, async (req, res) => {
  const { rows } = await q(
    'SELECT id,nombre,username,email,rol,ultimo_acceso FROM usuarios WHERE id=$1',
    [req.user.id]
  );
  res.json(rows[0] || {});
});

// POST /api/auth/cambiar-password
router.post('/cambiar-password', auth, async (req, res) => {
  const { password_actual, password_nuevo } = req.body;
  if (!password_actual || !password_nuevo)
    return res.status(400).json({ error: 'Campos requeridos' });
  try {
    const { rows } = await q('SELECT password_hash FROM usuarios WHERE id=$1', [req.user.id]);
    if (!(await bcrypt.compare(password_actual, rows[0].password_hash)))
      return res.status(401).json({ error: 'Contraseña actual incorrecta' });
    const hash = await bcrypt.hash(password_nuevo, 12);
    await q('UPDATE usuarios SET password_hash=$1,updated_at=NOW() WHERE id=$2', [hash, req.user.id]);
    res.json({ message: 'Contraseña actualizada' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/usuarios.js', `
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { q }  = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/usuarios
router.get('/', auth, role('admin'), async (req, res) => {
  try {
    const { rows } = await q(
      'SELECT id,nombre,username,email,rol,activo,ultimo_acceso,created_at FROM usuarios WHERE activo=true ORDER BY nombre'
    );
    res.json(rows);
  } catch (e) { err(res, e); }
});

// POST /api/usuarios
router.post('/', auth, role('admin'), async (req, res) => {
  const { nombre, username, email, password, rol = 'vendedor' } = req.body;
  if (!nombre || !username || !password)
    return res.status(400).json({ error: 'nombre, username y password requeridos' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await q(
      'INSERT INTO usuarios (nombre,username,email,password_hash,rol) VALUES ($1,$2,$3,$4,$5) RETURNING id,nombre,username,email,rol',
      [nombre, username, email, hash, rol]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    e.code === '23505'
      ? res.status(409).json({ error: 'El username ya existe' })
      : err(res, e, 'Error creando usuario');
  }
});

// PUT /api/usuarios/:id
router.put('/:id', auth, role('admin'), async (req, res) => {
  const { nombre, email, rol, activo } = req.body;
  try {
    const { rows } = await q(
      'UPDATE usuarios SET nombre=$1,email=$2,rol=$3,activo=$4,updated_at=NOW() WHERE id=$5 RETURNING id,nombre,email,rol,activo',
      [nombre, email, rol, activo, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// DELETE /api/usuarios/:id  (soft delete)
router.delete('/:id', auth, role('admin'), async (req, res) => {
  try {
    if (+req.params.id === req.user.id)
      return res.status(400).json({ error: 'No puedes eliminar tu propio usuario' });
    const { rows } = await q(
      'UPDATE usuarios SET activo=false, updated_at=NOW() WHERE id=$1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ message: 'Usuario desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/dashboard.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth } = require('../middleware/auth');
const { err }  = require('../middleware/helpers');

// GET /api/dashboard/kpis
router.get('/kpis', auth, async (req, res) => {
  // Fecha en timezone Guatemala (UTC-6)
  const ahora = new Date();
  const offsetGuatemala = -6 * 60;
  const localTime = new Date(ahora.getTime() + (offsetGuatemala - ahora.getTimezoneOffset()) * 60000);
  const hoy      = localTime.toISOString().split('T')[0];
  const mesInicio = \`\${localTime.getFullYear()}-\${String(localTime.getMonth() + 1).padStart(2, '0')}-01\`;

  try {
    const [vh, vm, inv, cli, crit, cc] = await Promise.all([
      q(\`SELECT COALESCE(SUM(total),0) t,COUNT(*) c FROM ventas
         WHERE DATE(fecha AT TIME ZONE 'America/Guatemala')=$1 AND estado!='CANCEL'\`, [hoy]),
      q(\`SELECT COALESCE(SUM(total),0) t,COUNT(*) c FROM ventas
         WHERE DATE(fecha AT TIME ZONE 'America/Guatemala')>=$1 AND estado!='CANCEL'\`, [mesInicio]),
      q(\`SELECT COALESCE(SUM(p.precio_compra*i.stock_actual),0) v, COUNT(DISTINCT p.id) n
         FROM inventario i JOIN productos p ON p.id=i.producto_id WHERE p.activo=true\`),
      q(\`SELECT COUNT(*) c FROM clientes WHERE activo=true\`),
      q(\`SELECT COUNT(*) c FROM inventario i JOIN productos p ON p.id=i.producto_id
         WHERE i.stock_actual<=i.stock_minimo AND p.activo=true\`),
      q(\`SELECT COALESCE(SUM(monto_total - COALESCE(monto_pagado,0)),0) s
         FROM cuentas_cobrar WHERE estado IN ('pendiente','parcial','vencida')\`),
    ]);
    res.json({
      ventas_hoy:         +vh.rows[0].t,
      ventas_hoy_count:   +vh.rows[0].c,
      ventas_mes:         +vm.rows[0].t,
      ventas_mes_count:   +vm.rows[0].c,
      valor_inventario:   +inv.rows[0].v,
      total_productos:    +inv.rows[0].n,
      clientes_activos:   +cli.rows[0].c,
      stock_critico:      +crit.rows[0].c,
      cuentas_por_cobrar: +cc.rows[0].s,
    });
  } catch (e) { err(res, e, 'Error KPIs'); }
});

// GET /api/dashboard/ventas-chart
router.get('/ventas-chart', auth, async (req, res) => {
  try {
    const { rows } = await q(\`
      SELECT DATE(fecha AT TIME ZONE 'America/Guatemala') AS fecha,
             COALESCE(SUM(total),0) total, COUNT(*) cant
      FROM ventas
      WHERE fecha AT TIME ZONE 'America/Guatemala' >= NOW() AT TIME ZONE 'America/Guatemala' - INTERVAL '30 days'
        AND estado!='CANCEL'
      GROUP BY 1 ORDER BY 1\`);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/dashboard/top-productos
router.get('/top-productos', auth, async (req, res) => {
  try {
    const { rows } = await q(\`
      SELECT p.nombre, SUM(dv.cantidad) unidades, SUM(dv.subtotal) ingresos
      FROM detalle_ventas dv
      JOIN productos p ON p.id=dv.producto_id
      JOIN ventas v ON v.id=dv.venta_id
      WHERE v.estado='FINALIZED'
        AND v.fecha AT TIME ZONE 'America/Guatemala' >= NOW() AT TIME ZONE 'America/Guatemala' - INTERVAL '30 days'
        AND p.activo=true
      GROUP BY p.id, p.nombre
      ORDER BY ingresos DESC
      LIMIT 5\`);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/dashboard/actividad
router.get('/actividad', auth, async (req, res) => {
  try {
    const { rows } = await q(\`
      SELECT a.*, u.nombre usuario_nombre
      FROM actividad_log a
      LEFT JOIN usuarios u ON u.id=a.usuario_id
      ORDER BY a.created_at DESC
      LIMIT 20\`);
    res.json(rows);
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/categorias.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/categorias
router.get('/', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM categorias ORDER BY nombre');
    res.json(rows);
  } catch (e) { err(res, e); }
});

// POST /api/categorias
router.post('/', auth, role('admin', 'supervisor'), async (req, res) => {
  const { nombre } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre requerido' });
  try {
    const { rows } = await q(
      'INSERT INTO categorias (nombre) VALUES ($1) RETURNING *',
      [nombre]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    e.code === '23505'
      ? res.status(409).json({ error: 'Ya existe una categoría con ese nombre' })
      : err(res, e, 'Error creando categoría');
  }
});

// PUT /api/categorias/:id
router.put('/:id', auth, role('admin', 'supervisor'), async (req, res) => {
  const { nombre } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre requerido' });
  try {
    const { rows } = await q(
      'UPDATE categorias SET nombre=$1 WHERE id=$2 RETURNING *',
      [nombre, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json(rows[0]);
  } catch (e) {
    e.code === '23505'
      ? res.status(409).json({ error: 'Ya existe una categoría con ese nombre' })
      : err(res, e);
  }
});

// DELETE /api/categorias/:id  (solo si no tiene productos activos)
router.delete('/:id', auth, role('admin'), async (req, res) => {
  try {
    const enUso = await q(
      'SELECT COUNT(*) FROM productos WHERE categoria_id=$1 AND activo=true',
      [req.params.id]
    );
    if (+enUso.rows[0].count > 0)
      return res.status(409).json({ error: 'No se puede eliminar: tiene productos activos asignados' });
    const { rows } = await q('DELETE FROM categorias WHERE id=$1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json({ message: 'Categoría eliminada' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/sucursales.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth } = require('../middleware/auth');
const { err }  = require('../middleware/helpers');

// GET /api/sucursales
router.get('/', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM sucursales WHERE activa=true ORDER BY nombre');
    res.json(rows);
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/productos.js', `
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth, role }       = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/productos
router.get('/', auth, async (req, res) => {
  const { buscar, categoria, activo = 'true', page = 1, limit = 50 } = req.query;
  const conds = ['p.activo=$1'], params = [activo === 'true']; let i = 2;
  if (buscar)    { conds.push(\`(p.nombre ILIKE $\${i} OR p.codigo ILIKE $\${i})\`); params.push('%' + buscar + '%'); i++; }
  if (categoria) { conds.push(\`p.categoria_id=$\${i++}\`); params.push(+categoria); }
  try {
    const { rows } = await q(\`
      SELECT p.*,c.nombre cat_nombre,
             i.stock_actual,i.stock_minimo,i.stock_maximo,i.ubicacion_bodega,
             ROUND((p.precio_venta-p.precio_compra)/NULLIF(p.precio_compra,0)*100,2) margen,
             CASE WHEN i.stock_actual<=0 THEN 'sin_stock'
                  WHEN i.stock_actual<=i.stock_minimo THEN 'critico'
                  WHEN i.stock_actual<=i.stock_minimo*1.5 THEN 'bajo' ELSE 'normal' END estado_stock
      FROM productos p JOIN categorias c ON c.id=p.categoria_id
      LEFT JOIN inventario i ON i.producto_id=p.id
      WHERE \${conds.join(' AND ')} ORDER BY p.nombre LIMIT $\${i++} OFFSET $\${i++}\`,
      [...params, +limit, (+page - 1) * +limit]);
    const cnt = await q(\`SELECT COUNT(*) FROM productos p WHERE \${conds.join(' AND ')}\`, params);
    res.json({ data: rows, total: +cnt.rows[0].count, page: +page, limit: +limit });
  } catch (e) { err(res, e, 'Error productos'); }
});

// GET /api/productos/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows } = await q(\`
      SELECT p.*,c.nombre cat_nombre,i.stock_actual,i.stock_minimo,i.stock_maximo,i.ubicacion_bodega
      FROM productos p JOIN categorias c ON c.id=p.categoria_id
      LEFT JOIN inventario i ON i.producto_id=p.id
      WHERE p.id=$1\`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// POST /api/productos
router.post('/', auth, role('admin', 'supervisor'), async (req, res) => {
  const {
    codigo, nombre, descripcion, categoria_id,
    precio_compra, precio_venta, unidad_medida,
    stock_inicial = 0, stock_minimo = 0, stock_maximo = 9999,
    ubicacion_bodega, sucursal_id = 1,
  } = req.body;
  if (!nombre || !categoria_id || !precio_compra || !precio_venta)
    return res.status(400).json({ error: 'Campos requeridos faltantes' });
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const pr = await cl.query(
      'INSERT INTO productos (codigo,nombre,descripcion,categoria_id,precio_compra,precio_venta,unidad_medida) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [codigo, nombre, descripcion, categoria_id, precio_compra, precio_venta, unidad_medida]
    );
    await cl.query(
      'INSERT INTO inventario (producto_id,sucursal_id,stock_actual,stock_minimo,stock_maximo,ubicacion_bodega) VALUES ($1,$2,$3,$4,$5,$6)',
      [pr.rows[0].id, sucursal_id, stock_inicial, stock_minimo, stock_maximo, ubicacion_bodega]
    );
    await cl.query('COMMIT');
    await logActivity('PRODUCTO_CREADO', \`Producto "\${nombre}" creado\`, 'productos', pr.rows[0].id, null, req.user.id);
    res.status(201).json(pr.rows[0]);
  } catch (e) { await cl.query('ROLLBACK'); err(res, e, 'Error creando producto'); }
  finally { cl.release(); }
});

// PUT /api/productos/:id
router.put('/:id', auth, role('admin', 'supervisor'), async (req, res) => {
  const { nombre, descripcion, categoria_id, precio_compra, precio_venta, unidad_medida, activo } = req.body;
  try {
    const { rows } = await q(
      'UPDATE productos SET nombre=$1,descripcion=$2,categoria_id=$3,precio_compra=$4,precio_venta=$5,unidad_medida=$6,activo=$7,updated_at=NOW() WHERE id=$8 RETURNING *',
      [nombre, descripcion, categoria_id, precio_compra, precio_venta, unidad_medida, activo, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// DELETE /api/productos/:id  (soft delete)
router.delete('/:id', auth, role('admin'), async (req, res) => {
  try {
    const { rows } = await q(
      'UPDATE productos SET activo=false, updated_at=NOW() WHERE id=$1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Producto no encontrado' });
    await logActivity('PRODUCTO_ELIMINADO', \`Producto ID \${req.params.id} desactivado\`, 'productos', +req.params.id, null, req.user.id);
    res.json({ message: 'Producto desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/inventario.js', `
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/inventario
router.get('/', auth, async (req, res) => {
  const { estado } = req.query;
  let extra = '';
  if (estado === 'critico')   extra = 'AND i.stock_actual<=i.stock_minimo AND i.stock_actual>0';
  else if (estado === 'sin_stock') extra = 'AND i.stock_actual<=0';
  else if (estado === 'bajo')      extra = 'AND i.stock_actual<=i.stock_minimo*1.5 AND i.stock_actual>i.stock_minimo';
  try {
    const { rows } = await q(\`
      SELECT p.id,p.codigo,p.nombre,c.nombre cat,p.unidad_medida,
             i.stock_actual,i.stock_minimo,i.stock_maximo,i.ubicacion_bodega,i.ultima_actualizacion,
             s.nombre sucursal,
             CASE WHEN i.stock_actual<=0 THEN 'sin_stock'
                  WHEN i.stock_actual<=i.stock_minimo THEN 'critico'
                  WHEN i.stock_actual<=i.stock_minimo*1.5 THEN 'bajo' ELSE 'normal' END estado,
             ROUND(i.stock_actual/NULLIF(i.stock_maximo,0)*100,1) pct_ocupacion
      FROM inventario i JOIN productos p ON p.id=i.producto_id JOIN categorias c ON c.id=p.categoria_id
      LEFT JOIN sucursales s ON s.id=i.sucursal_id
      WHERE p.activo=true \${extra} ORDER BY i.stock_actual ASC\`);
    res.json(rows);
  } catch (e) { err(res, e, 'Error inventario'); }
});

// POST /api/inventario/ajuste
router.post('/ajuste', auth, role('admin', 'supervisor', 'bodeguero'), async (req, res) => {
  const { producto_id, tipo, cantidad, motivo } = req.body;
  if (!producto_id || !tipo || !cantidad)
    return res.status(400).json({ error: 'producto_id, tipo y cantidad requeridos' });
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const { rows: inv } = await cl.query(
      'SELECT stock_actual FROM inventario WHERE producto_id=$1 FOR UPDATE',
      [producto_id]
    );
    if (!inv.length) throw new Error('Inventario no encontrado');
    const ant = +inv[0].stock_actual;
    const nvo = tipo === 'entrada' ? ant + cantidad : ant - cantidad;
    if (nvo < 0) throw new Error('Stock insuficiente para la operación');
    await cl.query(
      'UPDATE inventario SET stock_actual=$1,ultima_actualizacion=NOW() WHERE producto_id=$2',
      [nvo, producto_id]
    );
    await cl.query(
      'INSERT INTO movimientos_inventario (producto_id,tipo,cantidad,stock_anterior,stock_nuevo,motivo,usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [producto_id, tipo, cantidad, ant, nvo, motivo, req.user.id]
    );
    await cl.query('COMMIT');
    res.json({ stock_anterior: ant, stock_nuevo: nvo });
  } catch (e) { await cl.query('ROLLBACK'); err(res, e, e.message || 'Error ajuste'); }
  finally { cl.release(); }
});

// GET /api/inventario/movimientos
router.get('/movimientos', auth, async (req, res) => {
  const { producto_id, page = 1, limit = 50 } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (producto_id) { conds.push(\`m.producto_id=$\${i++}\`); params.push(+producto_id); }
  try {
    const { rows } = await q(\`
      SELECT m.*,p.nombre prod_nombre,u.nombre usuario
      FROM movimientos_inventario m
      JOIN productos p ON p.id=m.producto_id
      LEFT JOIN usuarios u ON u.id=m.usuario_id
      WHERE \${conds.join(' AND ')} ORDER BY m.created_at DESC LIMIT $\${i++} OFFSET $\${i++}\`,
      [...params, +limit, (+page - 1) * +limit]);
    res.json(rows);
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/clientes.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role }       = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/clientes
router.get('/', auth, async (req, res) => {
  const { buscar, tipo, page = 1, limit = 50 } = req.query;
  const conds = ['c.activo=true'], params = []; let i = 1;
  if (buscar) { conds.push(\`(c.nombre ILIKE $\${i} OR c.nit ILIKE $\${i} OR c.telefono ILIKE $\${i})\`); params.push('%' + buscar + '%'); i++; }
  if (tipo)   { conds.push(\`c.tipo=$\${i++}\`); params.push(tipo); }
  try {
    const { rows } = await q(\`
      SELECT c.*,
             COALESCE(SUM(v.total),0) total_compras,
             COUNT(v.id) num_pedidos,
             MAX(v.fecha) ultima_compra,
             COALESCE((SELECT SUM(monto_total - COALESCE(monto_pagado,0))
                       FROM cuentas_cobrar cc
                       WHERE cc.cliente_id=c.id AND cc.estado IN ('pendiente','parcial','vencida')),0) saldo_pendiente
      FROM clientes c LEFT JOIN ventas v ON v.cliente_id=c.id AND v.estado!='CANCEL'
      WHERE \${conds.join(' AND ')} GROUP BY c.id ORDER BY total_compras DESC LIMIT $\${i++} OFFSET $\${i++}\`,
      [...params, +limit, (+page - 1) * +limit]);
    const cnt = await q(\`SELECT COUNT(*) FROM clientes c WHERE \${conds.join(' AND ')}\`, params);
    res.json({ data: rows, total: +cnt.rows[0].count });
  } catch (e) { err(res, e, 'Error clientes'); }
});

// GET /api/clientes/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM clientes WHERE id=$1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Cliente no encontrado' });
    const historial = await q(
      'SELECT v.id,v.numero_factura,v.fecha,v.total,v.estado,v.metodo_pago FROM ventas v WHERE v.cliente_id=$1 ORDER BY v.fecha DESC LIMIT 20',
      [req.params.id]
    );
    res.json({ ...rows[0], historial: historial.rows });
  } catch (e) { err(res, e); }
});

// POST /api/clientes
router.post('/', auth, async (req, res) => {
  const {
    nombre, tipo = 'individual', nit, cui, telefono, email,
    direccion, municipio, departamento, credito_maximo = 0,
    dias_credito = 0, notas,
  } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre es requerido' });
  try {
    const { rows } = await q(
      'INSERT INTO clientes (nombre,tipo,nit,cui,telefono,email,direccion,municipio,departamento,credito_maximo,dias_credito,notas) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *',
      [nombre, tipo, nit, cui, telefono, email, direccion, municipio, departamento, credito_maximo, dias_credito, notas]
    );
    res.status(201).json(rows[0]);
  } catch (e) { err(res, e, 'Error creando cliente'); }
});

// PUT /api/clientes/:id
router.put('/:id', auth, async (req, res) => {
  const { nombre, tipo, nit, cui, telefono, email, direccion, municipio, departamento, credito_maximo, dias_credito, notas, activo } = req.body;
  try {
    const { rows } = await q(
      'UPDATE clientes SET nombre=$1,tipo=$2,nit=$3,cui=$4,telefono=$5,email=$6,direccion=$7,municipio=$8,departamento=$9,credito_maximo=$10,dias_credito=$11,notas=$12,activo=$13,updated_at=NOW() WHERE id=$14 RETURNING *',
      [nombre, tipo, nit, cui, telefono, email, direccion, municipio, departamento, credito_maximo, dias_credito, notas, activo, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// DELETE /api/clientes/:id  (soft delete)
router.delete('/:id', auth, role('admin'), async (req, res) => {
  try {
    const { rows } = await q(
      'UPDATE clientes SET activo=false, updated_at=NOW() WHERE id=$1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Cliente no encontrado' });
    await logActivity('CLIENTE_ELIMINADO', \`Cliente ID \${req.params.id} desactivado\`, 'clientes', +req.params.id, null, req.user.id);
    res.json({ message: 'Cliente desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/ventas.js', `
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth }             = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/ventas
router.get('/', auth, async (req, res) => {
  const { desde, hasta, estado, cliente_id, sucursal_id, page = 1, limit = 10 } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (desde)       { conds.push(\`v.fecha>=$\${i++}\`);       params.push(desde); }
  if (hasta)       { conds.push(\`v.fecha<=$\${i++}\`);       params.push(hasta + ' 23:59:59'); }
  if (estado)      { conds.push(\`v.estado=$\${i++}\`);       params.push(estado); }
  if (cliente_id)  { conds.push(\`v.cliente_id=$\${i++}\`);   params.push(+cliente_id); }
  if (sucursal_id) { conds.push(\`v.sucursal_id=$\${i++}\`);  params.push(+sucursal_id); }
  try {
    const { rows } = await q(\`
      SELECT v.*,c.nombre cliente_nombre,c.nit cliente_nit,u.nombre vendedor,s.nombre sucursal_nombre
      FROM ventas v
      LEFT JOIN clientes c  ON c.id=v.cliente_id
      LEFT JOIN usuarios u  ON u.id=v.usuario_id
      LEFT JOIN sucursales s ON s.id=v.sucursal_id
      WHERE \${conds.join(' AND ')} ORDER BY v.fecha DESC LIMIT $\${i++} OFFSET $\${i++}\`,
      [...params, +limit, (+page - 1) * +limit]);
    const cnt = await q(
      \`SELECT COUNT(*),COALESCE(SUM(total),0) s FROM ventas v WHERE \${conds.join(' AND ')} AND v.estado!='CANCEL'\`,
      params
    );
    res.json({ data: rows, total: +cnt.rows[0].count, monto_total: +cnt.rows[0].s, page: +page, limit: +limit });
  } catch (e) { err(res, e, 'Error ventas'); }
});

// GET /api/ventas/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows: vr } = await q(\`
      SELECT v.*,
             c.nombre cliente_nombre, c.nit cliente_nit,
             u.nombre vendedor, s.nombre sucursal_nombre
      FROM ventas v
      LEFT JOIN clientes c  ON c.id=v.cliente_id
      LEFT JOIN usuarios u  ON u.id=v.usuario_id
      LEFT JOIN sucursales s ON s.id=v.sucursal_id
      WHERE v.id=$1\`, [req.params.id]);
    if (!vr.length) return res.status(404).json({ error: 'Venta no encontrada' });
    const { rows: items } = await q(\`
      SELECT dv.*, p.nombre producto_nombre, p.nombre pn, p.codigo, p.unidad_medida
      FROM detalle_ventas dv JOIN productos p ON p.id=dv.producto_id
      WHERE dv.venta_id=$1\`, [req.params.id]);
    res.json({ ...vr[0], items, detalles: items });
  } catch (e) { err(res, e); }
});

// POST /api/ventas
router.post('/', auth, async (req, res) => {
  const {
    cliente_id, sucursal_id, items, metodo_pago = 'efectivo',
    descuento = 0, observaciones, aplica_iva = true,
  } = req.body;
  if (!items?.length) return res.status(400).json({ error: 'Se requiere al menos un producto' });
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const nf = await cl.query(
      "SELECT LPAD((COALESCE(MAX(CAST(SPLIT_PART(numero_factura,'-',2) AS INT)),0)+1)::text,6,'0') n FROM ventas"
    );
    const num = 'F-' + nf.rows[0].n;
    let sub = 0;
    for (const it of items) {
      const { rows: pr } = await cl.query(
        'SELECT precio_venta FROM productos WHERE id=$1 AND activo=true', [it.producto_id]
      );
      if (!pr.length) throw new Error('Producto no encontrado: ' + it.producto_id);
      const { rows: iv } = await cl.query(
        'SELECT stock_actual FROM inventario WHERE producto_id=$1 FOR UPDATE', [it.producto_id]
      );
      if (!iv.length || +iv[0].stock_actual < it.cantidad)
        throw new Error('Stock insuficiente para: ' + it.producto_id);
      it.precio = it.precio_unitario || +pr[0].precio_venta;
      it.subt   = it.precio * it.cantidad;
      sub += it.subt;
    }
    const iva   = aplica_iva ? (sub - descuento) * 0.12 : 0;
    const total = sub - descuento + iva;
    const { rows: vr } = await cl.query(
      'INSERT INTO ventas (numero_factura,cliente_id,sucursal_id,usuario_id,subtotal,descuento,iva,total,metodo_pago,observaciones) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
      [num, cliente_id, sucursal_id, req.user.id, sub, descuento, iva, total, metodo_pago, observaciones]
    );
    for (const it of items) {
      await cl.query(
        'INSERT INTO detalle_ventas (venta_id,producto_id,cantidad,precio_unitario,subtotal) VALUES ($1,$2,$3,$4,$5)',
        [vr[0].id, it.producto_id, it.cantidad, it.precio, it.subt]
      );
      await cl.query(
        'UPDATE inventario SET stock_actual=stock_actual-$1,ultima_actualizacion=NOW() WHERE producto_id=$2',
        [it.cantidad, it.producto_id]
      );
      await cl.query(
        "INSERT INTO movimientos_inventario (producto_id,tipo,cantidad,motivo,usuario_id) VALUES ($1,'salida',$2,$3,$4)",
        [it.producto_id, it.cantidad, 'Venta ' + num, req.user.id]
      );
    }
    if (metodo_pago === 'credito') {
      let dias = 30;
      if (cliente_id) {
        const r = await cl.query('SELECT dias_credito FROM clientes WHERE id=$1', [cliente_id]);
        dias = r.rows[0]?.dias_credito || 30;
      }
      const vence = new Date();
      vence.setDate(vence.getDate() + dias);
      await cl.query(
        \`INSERT INTO cuentas_cobrar (venta_id,cliente_id,monto_total,monto_pagado,estado,fecha_vence) VALUES ($1,$2,$3,0,'pendiente',$4)\`,
        [vr[0].id, cliente_id || null, total, vence.toISOString().split('T')[0]]
      );
    }
    await cl.query('COMMIT');
    await logActivity('VENTA_CREADA', \`Venta \${num} por Q\${total}\`, 'ventas', vr[0].id, total, req.user.id);
    res.status(201).json(vr[0]);
  } catch (e) { await cl.query('ROLLBACK'); err(res, e, e.message || 'Error procesando venta'); }
  finally { cl.release(); }
});

// PATCH /api/ventas/:id/estado
router.patch('/:id/estado', auth, async (req, res) => {
  const { estado } = req.body;
  if (!['PENDING', 'IN_PROCESS', 'FINALIZED', 'CANCEL'].includes(estado))
    return res.status(400).json({ error: 'Estado inválido' });
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const { rows } = await cl.query(
      "UPDATE ventas SET estado=$1,updated_at=NOW() WHERE id=$2 AND estado!='CANCEL' RETURNING *",
      [estado, req.params.id]
    );
    if (!rows.length) { await cl.query('ROLLBACK'); return res.status(404).json({ error: 'Venta no encontrada o ya cancelada' }); }
    if (estado === 'CANCEL') {
      const dets = await cl.query('SELECT * FROM detalle_ventas WHERE venta_id=$1', [req.params.id]);
      for (const d of dets.rows) {
        await cl.query(
          'UPDATE inventario SET stock_actual=stock_actual+$1,ultima_actualizacion=NOW() WHERE producto_id=$2',
          [d.cantidad, d.producto_id]
        );
        await cl.query(
          "INSERT INTO movimientos_inventario (producto_id,tipo,cantidad,motivo,usuario_id) VALUES ($1,'entrada',$2,$3,$4)",
          [d.producto_id, d.cantidad, 'Anulación ' + rows[0].numero_factura, req.user.id]
        );
      }
      await cl.query(
        "UPDATE cuentas_cobrar SET estado='pagada', monto_pagado=monto_total, updated_at=NOW() WHERE venta_id=$1",
        [req.params.id]
      );
    }
    await cl.query('COMMIT');
    res.json(rows[0]);
  } catch (e) { await cl.query('ROLLBACK'); err(res, e); }
  finally { cl.release(); }
});

module.exports = router;
`);

escribir('routes/proveedores.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role }       = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/proveedores
router.get('/', auth, async (req, res) => {
  const { buscar } = req.query;
  const conds = ['p.activo=true'], params = []; let i = 1;
  if (buscar) { conds.push(\`(p.nombre ILIKE $\${i} OR p.nit ILIKE $\${i})\`); params.push('%' + buscar + '%'); i++; }
  try {
    const { rows } = await q(\`
      SELECT p.*, COALESCE(SUM(oc.total),0) compras_totales, COUNT(oc.id) num_ordenes
      FROM proveedores p LEFT JOIN ordenes_compra oc ON oc.proveedor_id=p.id
      WHERE \${conds.join(' AND ')} GROUP BY p.id ORDER BY compras_totales DESC\`, params);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/proveedores/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM proveedores WHERE id=$1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Proveedor no encontrado' });
    const oc = await q(
      'SELECT * FROM ordenes_compra WHERE proveedor_id=$1 ORDER BY fecha DESC LIMIT 10',
      [req.params.id]
    );
    res.json({ ...rows[0], ordenes: oc.rows });
  } catch (e) { err(res, e); }
});

// POST /api/proveedores
router.post('/', auth, role('admin', 'supervisor'), async (req, res) => {
  const { nombre, razon_social, nit, contacto, telefono, email, direccion, departamento, categoria, plazo_credito = 0 } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre requerido' });
  try {
    const { rows } = await q(
      'INSERT INTO proveedores (nombre,razon_social,nit,contacto,telefono,email,direccion,departamento,categoria,plazo_credito) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
      [nombre, razon_social, nit, contacto, telefono, email, direccion, departamento, categoria, plazo_credito]
    );
    res.status(201).json(rows[0]);
  } catch (e) { err(res, e, 'Error creando proveedor'); }
});

// PUT /api/proveedores/:id
router.put('/:id', auth, role('admin', 'supervisor'), async (req, res) => {
  const { nombre, razon_social, nit, contacto, telefono, email, direccion, departamento, categoria, plazo_credito, activo } = req.body;
  try {
    const { rows } = await q(
      'UPDATE proveedores SET nombre=$1,razon_social=$2,nit=$3,contacto=$4,telefono=$5,email=$6,direccion=$7,departamento=$8,categoria=$9,plazo_credito=$10,activo=$11,updated_at=NOW() WHERE id=$12 RETURNING *',
      [nombre, razon_social, nit, contacto, telefono, email, direccion, departamento, categoria, plazo_credito, activo, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Proveedor no encontrado' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// DELETE /api/proveedores/:id  (soft delete)
router.delete('/:id', auth, role('admin', 'supervisor'), async (req, res) => {
  try {
    const { rows } = await q(
      'UPDATE proveedores SET activo=false, updated_at=NOW() WHERE id=$1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Proveedor no encontrado' });
    await logActivity('PROVEEDOR_ELIMINADO', \`Proveedor ID \${req.params.id} desactivado\`, 'proveedores', +req.params.id, null, req.user.id);
    res.json({ message: 'Proveedor desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/compras.js', `
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/compras
router.get('/', auth, async (req, res) => {
  const { estado, proveedor_id, page = 1, limit = 20 } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (estado)       { conds.push(\`oc.estado=$\${i++}\`);       params.push(estado); }
  if (proveedor_id) { conds.push(\`oc.proveedor_id=$\${i++}\`); params.push(+proveedor_id); }
  try {
    const { rows } = await q(\`
      SELECT oc.*,p.nombre prov_nombre,u.nombre creado_por
      FROM ordenes_compra oc
      JOIN proveedores p ON p.id=oc.proveedor_id
      LEFT JOIN usuarios u ON u.id=oc.usuario_id
      WHERE \${conds.join(' AND ')} ORDER BY oc.fecha DESC LIMIT $\${i++} OFFSET $\${i++}\`,
      [...params, +limit, (+page - 1) * +limit]);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/compras/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows: oc } = await q(\`
      SELECT oc.*,p.nombre pn,u.nombre un
      FROM ordenes_compra oc
      JOIN proveedores p ON p.id=oc.proveedor_id
      LEFT JOIN usuarios u ON u.id=oc.usuario_id
      WHERE oc.id=$1\`, [req.params.id]);
    if (!oc.length) return res.status(404).json({ error: 'Orden no encontrada' });
    const { rows: items } = await q(\`
      SELECT doc.*,pr.nombre prod_nombre,pr.codigo
      FROM detalle_ordenes_compra doc
      JOIN productos pr ON pr.id=doc.producto_id
      WHERE doc.orden_id=$1\`, [req.params.id]);
    res.json({ ...oc[0], items });
  } catch (e) { err(res, e); }
});

// POST /api/compras
router.post('/', auth, role('admin', 'supervisor'), async (req, res) => {
  const { proveedor_id, sucursal_id, items, observaciones, fecha_entrega } = req.body;
  if (!proveedor_id || !items?.length)
    return res.status(400).json({ error: 'Proveedor e items requeridos' });
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const nc = await cl.query(
      "SELECT LPAD((COALESCE(MAX(CAST(SPLIT_PART(numero_orden,'-',2) AS INT)),0)+1)::text,4,'0') n FROM ordenes_compra"
    );
    const num = 'OC-' + nc.rows[0].n;
    const sub = items.reduce((a, i) => a + (i.cantidad * i.precio_unitario), 0);
    const iva  = sub * 0.12;
    const { rows: oc } = await cl.query(
      'INSERT INTO ordenes_compra (numero_orden,proveedor_id,sucursal_id,usuario_id,subtotal,iva,total,observaciones,fecha_entrega) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
      [num, proveedor_id, sucursal_id, req.user.id, sub, iva, sub + iva, observaciones, fecha_entrega]
    );
    for (const it of items)
      await cl.query(
        'INSERT INTO detalle_ordenes_compra (orden_id,producto_id,cantidad,precio_unitario,subtotal) VALUES ($1,$2,$3,$4,$5)',
        [oc[0].id, it.producto_id, it.cantidad, it.precio_unitario, it.cantidad * it.precio_unitario]
      );
    await cl.query('COMMIT');
    res.status(201).json(oc[0]);
  } catch (e) { await cl.query('ROLLBACK'); err(res, e, 'Error OC'); }
  finally { cl.release(); }
});

// PATCH /api/compras/:id/estado
router.patch('/:id/estado', auth, role('admin', 'supervisor'), async (req, res) => {
  const { estado } = req.body;
  try {
    const { rows } = await q(
      'UPDATE ordenes_compra SET estado=$1,updated_at=NOW() WHERE id=$2 RETURNING *',
      [estado, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Orden no encontrada' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// PATCH /api/compras/:id/recibir
router.patch('/:id/recibir', auth, role('admin', 'supervisor', 'bodeguero'), async (req, res) => {
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const { rows: oc } = await cl.query(
      "UPDATE ordenes_compra SET estado='recibida',fecha_recepcion=NOW(),updated_at=NOW() WHERE id=$1 AND estado!='recibida' RETURNING *",
      [req.params.id]
    );
    if (!oc.length) throw new Error('Orden no encontrada o ya recibida');
    const { rows: dets } = await cl.query('SELECT * FROM detalle_ordenes_compra WHERE orden_id=$1', [req.params.id]);
    for (const d of dets) {
      const { rows: iv } = await cl.query('SELECT id FROM inventario WHERE producto_id=$1', [d.producto_id]);
      if (iv.length)
        await cl.query('UPDATE inventario SET stock_actual=stock_actual+$1,ultima_actualizacion=NOW() WHERE producto_id=$2', [d.cantidad, d.producto_id]);
      else
        await cl.query('INSERT INTO inventario (producto_id,stock_actual) VALUES ($1,$2)', [d.producto_id, d.cantidad]);
      await cl.query(
        "INSERT INTO movimientos_inventario (producto_id,tipo,cantidad,motivo,usuario_id) VALUES ($1,'entrada',$2,$3,$4)",
        [d.producto_id, d.cantidad, 'Recepción ' + oc[0].numero_orden, req.user.id]
      );
    }
    await cl.query('COMMIT');
    res.json({ message: 'Orden recibida y stock actualizado', orden: oc[0] });
  } catch (e) { await cl.query('ROLLBACK'); err(res, e, e.message || 'Error recepción'); }
  finally { cl.release(); }
});

module.exports = router;
`);

escribir('routes/cuentasCobrar.js', `
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth }             = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/cuentas-cobrar
router.get('/', auth, async (req, res) => {
  const { estado, cliente_id } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (estado)     { conds.push(\`cc.estado=$\${i++}\`);     params.push(estado); }
  if (cliente_id) { conds.push(\`cc.cliente_id=$\${i++}\`); params.push(+cliente_id); }
  try {
    const { rows } = await q(\`
      SELECT cc.*,
             (cc.monto_total - COALESCE(cc.monto_pagado,0)) AS saldo,
             c.nombre AS cliente_nombre,
             v.numero_factura
      FROM cuentas_cobrar cc
      LEFT JOIN clientes c ON c.id=cc.cliente_id
      JOIN ventas v ON v.id=cc.venta_id
      WHERE \${conds.join(' AND ')}
      ORDER BY cc.fecha_vence ASC NULLS LAST\`, params);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// POST /api/cuentas-cobrar/:id/pago
router.post('/:id/pago', auth, async (req, res) => {
  const { monto, metodo_pago = 'efectivo', referencia } = req.body;
  if (!monto || monto <= 0) return res.status(400).json({ error: 'Monto inválido' });
  const cl = await pool.connect();
  try {
    await cl.query('BEGIN');
    const { rows: cc } = await cl.query(
      'SELECT * FROM cuentas_cobrar WHERE id=$1 FOR UPDATE',
      [req.params.id]
    );
    if (!cc.length) throw new Error('Cuenta no encontrada');
    const saldo_actual = Number(cc[0].monto_total) - Number(cc[0].monto_pagado ?? 0);
    if (saldo_actual < monto) throw new Error('Monto supera el saldo pendiente');
    const nuevo_pagado = Number(cc[0].monto_pagado ?? 0) + monto;
    const nuevo_estado = nuevo_pagado >= Number(cc[0].monto_total) ? 'pagada'
                       : nuevo_pagado > 0 ? 'parcial' : 'pendiente';
    await cl.query(
      'UPDATE cuentas_cobrar SET monto_pagado=$1, estado=$2, updated_at=NOW() WHERE id=$3',
      [nuevo_pagado, nuevo_estado, req.params.id]
    );
    await cl.query(
      'INSERT INTO pagos (cuenta_id,monto,metodo_pago,referencia,usuario_id) VALUES ($1,$2,$3,$4,$5)',
      [req.params.id, monto, metodo_pago, referencia, req.user.id]
    );
    await cl.query('COMMIT');
    await logActivity(
      'PAGO_REGISTRADO', \`Abono Q\${monto} a cuenta \${req.params.id}\`,
      'cuentas_cobrar', +req.params.id, monto, req.user.id
    );
    res.json({
      message: 'Pago registrado',
      nuevo_estado,
      saldo: Number(cc[0].monto_total) - nuevo_pagado,
    });
  } catch (e) { await cl.query('ROLLBACK'); err(res, e, e.message || 'Error registrando pago'); }
  finally { cl.release(); }
});

module.exports = router;
`);

escribir('routes/reportes.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth } = require('../middleware/auth');
const { err }  = require('../middleware/helpers');

// GET /api/reportes/ventas
router.get('/ventas', auth, async (req, res) => {
  const { desde = '2020-01-01', hasta = '2099-12-31', agrupar = 'dia' } = req.query;
  try {
    const trunc = { dia: "'day'", semana: "'week'", mes: "'month'" }[agrupar] || "'day'";
    const [res1, res2, res3, res4] = await Promise.all([
      q(\`SELECT COUNT(*) t,COALESCE(SUM(total),0) m,COALESCE(AVG(total),0) avg,
                COALESCE(SUM(iva),0) iva,COALESCE(SUM(descuento),0) desc_
         FROM ventas WHERE fecha BETWEEN $1 AND $2 AND estado='FINALIZED'\`,
        [desde, hasta + ' 23:59:59']),
      q(\`SELECT DATE_TRUNC(\${trunc},fecha)::date f,SUM(total) m,COUNT(*) c
         FROM ventas WHERE fecha BETWEEN $1 AND $2 AND estado='FINALIZED' GROUP BY 1 ORDER BY 1\`,
        [desde, hasta + ' 23:59:59']),
      q(\`SELECT p.nombre,SUM(dv.cantidad) u,SUM(dv.subtotal) i
         FROM detalle_ventas dv JOIN productos p ON p.id=dv.producto_id
         JOIN ventas v ON v.id=dv.venta_id
         WHERE v.estado='FINALIZED' AND v.fecha BETWEEN $1 AND $2
         GROUP BY p.id,p.nombre ORDER BY i DESC LIMIT 10\`,
        [desde, hasta + ' 23:59:59']),
      q(\`SELECT c.nombre cat,SUM(dv.subtotal) total
         FROM detalle_ventas dv JOIN productos p ON p.id=dv.producto_id
         JOIN categorias c ON c.id=p.categoria_id JOIN ventas v ON v.id=dv.venta_id
         WHERE v.estado='FINALIZED' AND v.fecha BETWEEN $1 AND $2
         GROUP BY c.id,c.nombre ORDER BY total DESC\`,
        [desde, hasta + ' 23:59:59']),
    ]);
    res.json({
      resumen: res1.rows[0],
      serie: res2.rows,
      top_productos: res3.rows,
      por_categoria: res4.rows,
    });
  } catch (e) { err(res, e, 'Error reporte ventas'); }
});

// GET /api/reportes/inventario
router.get('/inventario', auth, async (req, res) => {
  try {
    const [criticos, valorizado, movs] = await Promise.all([
      q(\`SELECT p.nombre,i.stock_actual,i.stock_minimo,i.stock_minimo-i.stock_actual faltante
         FROM inventario i JOIN productos p ON p.id=i.producto_id
         WHERE i.stock_actual<=i.stock_minimo AND p.activo=true ORDER BY faltante DESC\`),
      q(\`SELECT c.nombre cat,COUNT(p.id) productos,SUM(i.stock_actual*p.precio_compra) valor
         FROM inventario i JOIN productos p ON p.id=i.producto_id
         JOIN categorias c ON c.id=p.categoria_id WHERE p.activo=true
         GROUP BY c.id,c.nombre ORDER BY valor DESC\`),
      q(\`SELECT tipo,COUNT(*) c,SUM(cantidad) cant
         FROM movimientos_inventario
         WHERE created_at>=NOW()-INTERVAL '30 days' GROUP BY tipo\`),
    ]);
    res.json({ criticos: criticos.rows, valorizado: valorizado.rows, movimientos: movs.rows });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('routes/configuracion.js', `
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/configuracion
router.get('/', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM configuracion ORDER BY clave');
    res.json(rows);
  } catch (e) { err(res, e); }
});

// PUT /api/configuracion
router.put('/', auth, role('admin'), async (req, res) => {
  const { config } = req.body;
  if (!Array.isArray(config)) return res.status(400).json({ error: 'config debe ser un arreglo' });
  try {
    for (const c of config)
      await q('UPDATE configuracion SET valor=$1,updated_at=NOW() WHERE clave=$2', [c.valor, c.clave]);
    res.json({ message: 'Configuración guardada' });
  } catch (e) { err(res, e); }
});

module.exports = router;
`);

escribir('manage-users.js', `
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
        if (ch === '\n' || ch === '\r' || ch === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', handler);
          process.stdout.write('\n');
          resolve(input);
        } else if (ch === '\u0003') {
          process.exit();
        } else if (ch === '\u007f') {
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
  process.stdout.write('\x1Bc');
}

function linea(char = '─', largo = 56) {
  return char.repeat(largo);
}

function encabezado(titulo) {
  console.log('\n' + linea('═'));
  console.log(\`  🌱 AGROSERVICIO EL TRIUNFO — \${titulo}\`);
  console.log(linea('═'));
}

// ── LISTAR usuarios ──────────────────────────────────────────
async function listarUsuarios() {
  limpiarPantalla();
  encabezado('LISTA DE USUARIOS');

  const { rows } = await pool.query(\`
    SELECT id, nombre, username, email, rol, activo,
           TO_CHAR(ultimo_acceso, 'DD/MM/YY HH24:MI') ultimo_acceso
    FROM usuarios
    ORDER BY activo DESC, nombre ASC
  \`);

  if (!rows.length) {
    console.log('\n  ⚠️  No hay usuarios registrados.\n');
    return;
  }

  console.log(\`\n  \${'ID'.padEnd(4)} \${'USUARIO'.padEnd(13)} \${'NOMBRE'.padEnd(22)} \${'ROL'.padEnd(12)} \${'ACTIVO'.padEnd(7)} ÚLTIMO ACCESO\`);
  console.log('  ' + linea('─', 75));

  rows.forEach(u => {
    const estado = u.activo ? '✅' : '❌';
    const acceso = u.ultimo_acceso || 'Nunca';
    console.log(
      \`  \${String(u.id).padEnd(4)} \${u.username.padEnd(13)} \${u.nombre.substring(0,21).padEnd(22)} \${u.rol.padEnd(12)} \${estado.padEnd(7)} \${acceso}\`
    );
  });

  console.log(\`\n  Total: \${rows.length} usuario(s)\n\`);
}

// ── CREAR usuario ────────────────────────────────────────────
async function crearUsuario() {
  limpiarPantalla();
  encabezado('CREAR NUEVO USUARIO');
  console.log('  (Deja en blanco para cancelar)\n');

  const nombre = await preguntar('  Nombre completo : ');
  if (!nombre.trim()) return console.log('\n  ⚠️  Cancelado.\n');

  const username = await preguntar('  Username        : ');
  if (!username.trim()) return console.log('\n  ⚠️  Cancelado.\n');

  const email = await preguntar('  Email           : ');

  console.log('\n  Roles disponibles: admin | supervisor | vendedor | bodeguero');
  const rol = (await preguntar('  Rol             : ')).trim() || 'vendedor';

  const password = await preguntar('  Contraseña      : ', true);
  if (!password.trim()) return console.log('\n  ⚠️  Cancelado.\n');

  const confirmar = await preguntar('  Confirmar pass  : ', true);
  if (password !== confirmar) return console.log('\n  ❌ Las contraseñas no coinciden.\n');

  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(\`
      INSERT INTO usuarios (nombre, username, email, password_hash, rol, activo)
      VALUES ($1, $2, $3, $4, $5, true)
      RETURNING id, username, nombre, rol
    \`, [nombre.trim(), username.trim(), email.trim() || null, hash, rol]);

    console.log(\`\n  ✅ Usuario creado exitosamente:\`);
    console.log(\`     ID: \${rows[0].id}  |  \${rows[0].username}  |  \${rows[0].nombre}  |  \${rows[0].rol}\n\`);
  } catch (e) {
    if (e.code === '23505') console.log('\n  ❌ El username ya existe. Elige otro.\n');
    else console.log('\n  ❌ Error:', e.message, '\n');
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
  if (!rows.length) return console.log('\n  ❌ Usuario no encontrado.\n');

  const u = rows[0];
  console.log(\`\n  Editando: \${u.nombre} (\${u.username})\`);
  console.log('  Presiona ENTER para mantener el valor actual.\n');

  const nombre   = (await preguntar(\`  Nombre [\${u.nombre}]: \`)).trim()   || u.nombre;
  const email    = (await preguntar(\`  Email  [\${u.email || ''}]: \`)).trim() || u.email;
  console.log('  Roles: admin | supervisor | vendedor | bodeguero');
  const rol      = (await preguntar(\`  Rol    [\${u.rol}]: \`)).trim()      || u.rol;
  const activoStr = (await preguntar(\`  Activo [\${u.activo ? 'si' : 'no'}] (si/no): \`)).trim().toLowerCase();
  const activo   = activoStr === '' ? u.activo : activoStr === 'si';

  await pool.query(\`
    UPDATE usuarios SET nombre=$1, email=$2, rol=$3, activo=$4, updated_at=NOW()
    WHERE id=$5
  \`, [nombre, email, rol, activo, id]);

  console.log(\`\n  ✅ Usuario #\${id} actualizado correctamente.\n\`);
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
  if (!rows.length) return console.log('\n  ❌ Usuario no encontrado.\n');

  console.log(\`\n  Usuario: \${rows[0].nombre} (\${rows[0].username})\n\`);

  const password  = await preguntar('  Nueva contraseña : ', true);
  if (!password.trim()) return console.log('\n  ⚠️  Cancelado.\n');

  const confirmar = await preguntar('  Confirmar        : ', true);
  if (password !== confirmar) return console.log('\n  ❌ Las contraseñas no coinciden.\n');

  const hash = await bcrypt.hash(password, 12);
  await pool.query('UPDATE usuarios SET password_hash=$1, updated_at=NOW() WHERE id=$2', [hash, id]);

  console.log(\`\n  ✅ Contraseña de '\${rows[0].username}' actualizada.\n\`);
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
  if (!rows.length) return console.log('\n  ❌ Usuario no encontrado.\n');

  const u = rows[0];
  const nuevoEstado = !u.activo;
  const accion = nuevoEstado ? 'ACTIVAR' : 'DESACTIVAR';

  const conf = (await preguntar(\`\n  ¿Confirmas \${accion} a '\${u.username}'? (si/no): \`)).toLowerCase();
  if (conf !== 'si') return console.log('\n  ⚠️  Cancelado.\n');

  await pool.query('UPDATE usuarios SET activo=$1, updated_at=NOW() WHERE id=$2', [nuevoEstado, id]);
  console.log(\`\n  ✅ Usuario '\${u.username}' \${nuevoEstado ? '✅ activado' : '❌ desactivado'}.\n\`);
}

// ── ELIMINAR usuario (hard delete) ──────────────────────────
async function eliminarUsuario() {
  limpiarPantalla();
  encabezado('ELIMINAR USUARIO PERMANENTEMENTE');
  console.log('  ⚠️  Esta acción NO se puede deshacer.\n');

  await listarUsuarios();

  const idStr = await preguntar('  ID del usuario a eliminar (0 para cancelar): ');
  const id = parseInt(idStr);
  if (!id) return;

  const { rows } = await pool.query('SELECT id, username, nombre FROM usuarios WHERE id=$1', [id]);
  if (!rows.length) return console.log('\n  ❌ Usuario no encontrado.\n');

  const conf = (await preguntar(\`\n  ¿Seguro que deseas ELIMINAR a '\${rows[0].username}'? Escribe su username para confirmar: \`)).trim();
  if (conf !== rows[0].username) return console.log('\n  ⚠️  Username incorrecto. Operación cancelada.\n');

  try {
    await pool.query('DELETE FROM usuarios WHERE id=$1', [id]);
    console.log(\`\n  ✅ Usuario '\${rows[0].username}' eliminado permanentemente.\n\`);
  } catch (e) {
    console.log('\n  ❌ No se puede eliminar: el usuario tiene registros asociados.');
    console.log('     Usa "Desactivar" en su lugar.\n');
  }
}

// ── MENÚ PRINCIPAL ───────────────────────────────────────────
async function menu() {
  while (true) {
    limpiarPantalla();
    encabezado('GESTIÓN DE USUARIOS');
    console.log(\`
  1. 📋  Listar todos los usuarios
  2. ➕  Crear nuevo usuario
  3. ✏️   Editar usuario (nombre, email, rol, estado)
  4. 🔑  Cambiar contraseña
  5. 🔄  Activar / Desactivar usuario
  6. 🗑️   Eliminar usuario permanentemente
  0. 🚪  Salir
\`);
    const opcion = (await preguntar('  Elige una opción: ')).trim();

    switch (opcion) {
      case '1': await listarUsuarios();   await preguntar('\n  Presiona ENTER para continuar...'); break;
      case '2': await crearUsuario();     await preguntar('\n  Presiona ENTER para continuar...'); break;
      case '3': await editarUsuario();    await preguntar('\n  Presiona ENTER para continuar...'); break;
      case '4': await cambiarPassword();  await preguntar('\n  Presiona ENTER para continuar...'); break;
      case '5': await toggleUsuario();    await preguntar('\n  Presiona ENTER para continuar...'); break;
      case '6': await eliminarUsuario();  await preguntar('\n  Presiona ENTER para continuar...'); break;
      case '0':
        console.log('\n  👋 Hasta luego.\n');
        rl.close();
        await pool.end();
        process.exit(0);
      default:
        console.log('\n  ⚠️  Opción inválida.\n');
        await new Promise(r => setTimeout(r, 800));
    }
  }
}

// ── ARRANQUE ─────────────────────────────────────────────────
(async () => {
  try {
    await pool.query('SELECT NOW()');
  } catch (e) {
    console.error('\n❌ No se pudo conectar a PostgreSQL:', e.message);
    console.error('   Verifica tu .env y que PostgreSQL esté corriendo.\n');
    process.exit(1);
  }
  await menu();
})();
`);


console.log('\n╔══════════════════════════════════════════════════════╗');
console.log('║  ✅ Estructura creada correctamente                 ║');
console.log('╠══════════════════════════════════════════════════════╣');
console.log('║  backend/                                           ║');
console.log('║  ├── db/pool.js                                     ║');
console.log('║  ├── middleware/auth.js                             ║');
console.log('║  ├── middleware/helpers.js                          ║');
console.log('║  ├── routes/  (14 archivos)                         ║');
console.log('║  ├── index.js                                       ║');
console.log('║  └── manage-users.js                                ║');
console.log('╠══════════════════════════════════════════════════════╣');
console.log('║  Ahora ejecuta:  npm run dev                        ║');
console.log('╚══════════════════════════════════════════════════════╝\n');
