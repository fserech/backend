
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/compras
router.get('/', auth, async (req, res) => {
  const { estado, proveedor_id, page = 1, limit = 20 } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (estado)       { conds.push(`oc.estado=$${i++}`);       params.push(estado); }
  if (proveedor_id) { conds.push(`oc.proveedor_id=$${i++}`); params.push(+proveedor_id); }
  try {
    const { rows } = await q(`
      SELECT oc.*,p.nombre prov_nombre,u.nombre creado_por
      FROM ordenes_compra oc
      JOIN proveedores p ON p.id=oc.proveedor_id
      LEFT JOIN usuarios u ON u.id=oc.usuario_id
      WHERE ${conds.join(' AND ')} ORDER BY oc.fecha DESC LIMIT $${i++} OFFSET $${i++}`,
      [...params, +limit, (+page - 1) * +limit]);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/compras/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows: oc } = await q(`
      SELECT oc.*,p.nombre pn,u.nombre un
      FROM ordenes_compra oc
      JOIN proveedores p ON p.id=oc.proveedor_id
      LEFT JOIN usuarios u ON u.id=oc.usuario_id
      WHERE oc.id=$1`, [req.params.id]);
    if (!oc.length) return res.status(404).json({ error: 'Orden no encontrada' });
    const { rows: items } = await q(`
      SELECT doc.*,pr.nombre prod_nombre,pr.codigo
      FROM detalle_ordenes_compra doc
      JOIN productos pr ON pr.id=doc.producto_id
      WHERE doc.orden_id=$1`, [req.params.id]);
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
