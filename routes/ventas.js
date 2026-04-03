
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth }             = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/ventas
router.get('/', auth, async (req, res) => {
  const { desde, hasta, estado, cliente_id, sucursal_id, page = 1, limit = 10 } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (desde)       { conds.push(`v.fecha>=$${i++}`);       params.push(desde); }
  if (hasta)       { conds.push(`v.fecha<=$${i++}`);       params.push(hasta + ' 23:59:59'); }
  if (estado)      { conds.push(`v.estado=$${i++}`);       params.push(estado); }
  if (cliente_id)  { conds.push(`v.cliente_id=$${i++}`);   params.push(+cliente_id); }
  if (sucursal_id) { conds.push(`v.sucursal_id=$${i++}`);  params.push(+sucursal_id); }
  try {
    const { rows } = await q(`
      SELECT v.*,c.nombre cliente_nombre,c.nit cliente_nit,u.nombre vendedor,s.nombre sucursal_nombre
      FROM ventas v
      LEFT JOIN clientes c  ON c.id=v.cliente_id
      LEFT JOIN usuarios u  ON u.id=v.usuario_id
      LEFT JOIN sucursales s ON s.id=v.sucursal_id
      WHERE ${conds.join(' AND ')} ORDER BY v.fecha DESC LIMIT $${i++} OFFSET $${i++}`,
      [...params, +limit, (+page - 1) * +limit]);
    const cnt = await q(
      `SELECT COUNT(*),COALESCE(SUM(total),0) s FROM ventas v WHERE ${conds.join(' AND ')} AND v.estado!='CANCEL'`,
      params
    );
    res.json({ data: rows, total: +cnt.rows[0].count, monto_total: +cnt.rows[0].s, page: +page, limit: +limit });
  } catch (e) { err(res, e, 'Error ventas'); }
});

// GET /api/ventas/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows: vr } = await q(`
      SELECT v.*,
             c.nombre cliente_nombre, c.nit cliente_nit,
             u.nombre vendedor, s.nombre sucursal_nombre
      FROM ventas v
      LEFT JOIN clientes c  ON c.id=v.cliente_id
      LEFT JOIN usuarios u  ON u.id=v.usuario_id
      LEFT JOIN sucursales s ON s.id=v.sucursal_id
      WHERE v.id=$1`, [req.params.id]);
    if (!vr.length) return res.status(404).json({ error: 'Venta no encontrada' });
    const { rows: items } = await q(`
      SELECT dv.*, p.nombre producto_nombre, p.nombre pn, p.codigo, p.unidad_medida
      FROM detalle_ventas dv JOIN productos p ON p.id=dv.producto_id
      WHERE dv.venta_id=$1`, [req.params.id]);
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
        `INSERT INTO cuentas_cobrar (venta_id,cliente_id,monto_total,monto_pagado,estado,fecha_vence) VALUES ($1,$2,$3,0,'pendiente',$4)`,
        [vr[0].id, cliente_id || null, total, vence.toISOString().split('T')[0]]
      );
    }
    await cl.query('COMMIT');
    await logActivity('VENTA_CREADA', `Venta ${num} por Q${total}`, 'ventas', vr[0].id, total, req.user.id);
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
