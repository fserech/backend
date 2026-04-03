
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role }       = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/clientes
router.get('/', auth, async (req, res) => {
  const { buscar, tipo, page = 1, limit = 50 } = req.query;
  const conds = ['c.activo=true'], params = []; let i = 1;
  if (buscar) { conds.push(`(c.nombre ILIKE $${i} OR c.nit ILIKE $${i} OR c.telefono ILIKE $${i})`); params.push('%' + buscar + '%'); i++; }
  if (tipo)   { conds.push(`c.tipo=$${i++}`); params.push(tipo); }
  try {
    const { rows } = await q(`
      SELECT c.*,
             COALESCE(SUM(v.total),0) total_compras,
             COUNT(v.id) num_pedidos,
             MAX(v.fecha) ultima_compra,
             COALESCE((SELECT SUM(monto_total - COALESCE(monto_pagado,0))
                       FROM cuentas_cobrar cc
                       WHERE cc.cliente_id=c.id AND cc.estado IN ('pendiente','parcial','vencida')),0) saldo_pendiente
      FROM clientes c LEFT JOIN ventas v ON v.cliente_id=c.id AND v.estado!='CANCEL'
      WHERE ${conds.join(' AND ')} GROUP BY c.id ORDER BY total_compras DESC LIMIT $${i++} OFFSET $${i++}`,
      [...params, +limit, (+page - 1) * +limit]);
    const cnt = await q(`SELECT COUNT(*) FROM clientes c WHERE ${conds.join(' AND ')}`, params);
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
    await logActivity('CLIENTE_ELIMINADO', `Cliente ID ${req.params.id} desactivado`, 'clientes', +req.params.id, null, req.user.id);
    res.json({ message: 'Cliente desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
