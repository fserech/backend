
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth }             = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/cuentas-cobrar
router.get('/', auth, async (req, res) => {
  const { estado, cliente_id } = req.query;
  const conds = ['1=1'], params = []; let i = 1;
  if (estado)     { conds.push(`cc.estado=$${i++}`);     params.push(estado); }
  if (cliente_id) { conds.push(`cc.cliente_id=$${i++}`); params.push(+cliente_id); }
  try {
    const { rows } = await q(`
      SELECT cc.*,
             (cc.monto_total - COALESCE(cc.monto_pagado,0)) AS saldo,
             c.nombre AS cliente_nombre,
             v.numero_factura
      FROM cuentas_cobrar cc
      LEFT JOIN clientes c ON c.id=cc.cliente_id
      JOIN ventas v ON v.id=cc.venta_id
      WHERE ${conds.join(' AND ')}
      ORDER BY cc.fecha_vence ASC NULLS LAST`, params);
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
      'PAGO_REGISTRADO', `Abono Q${monto} a cuenta ${req.params.id}`,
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
