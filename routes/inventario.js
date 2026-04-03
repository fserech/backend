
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
    const { rows } = await q(`
      SELECT p.id,p.codigo,p.nombre,c.nombre cat,p.unidad_medida,
             i.stock_actual,i.stock_minimo,i.stock_maximo,i.ubicacion_bodega,i.ultima_actualizacion,
             s.nombre sucursal,
             CASE WHEN i.stock_actual<=0 THEN 'sin_stock'
                  WHEN i.stock_actual<=i.stock_minimo THEN 'critico'
                  WHEN i.stock_actual<=i.stock_minimo*1.5 THEN 'bajo' ELSE 'normal' END estado,
             ROUND(i.stock_actual/NULLIF(i.stock_maximo,0)*100,1) pct_ocupacion
      FROM inventario i JOIN productos p ON p.id=i.producto_id JOIN categorias c ON c.id=p.categoria_id
      LEFT JOIN sucursales s ON s.id=i.sucursal_id
      WHERE p.activo=true ${extra} ORDER BY i.stock_actual ASC`);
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
  if (producto_id) { conds.push(`m.producto_id=$${i++}`); params.push(+producto_id); }
  try {
    const { rows } = await q(`
      SELECT m.*,p.nombre prod_nombre,u.nombre usuario
      FROM movimientos_inventario m
      JOIN productos p ON p.id=m.producto_id
      LEFT JOIN usuarios u ON u.id=m.usuario_id
      WHERE ${conds.join(' AND ')} ORDER BY m.created_at DESC LIMIT $${i++} OFFSET $${i++}`,
      [...params, +limit, (+page - 1) * +limit]);
    res.json(rows);
  } catch (e) { err(res, e); }
});

module.exports = router;
