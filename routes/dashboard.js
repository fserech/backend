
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
  const mesInicio = `${localTime.getFullYear()}-${String(localTime.getMonth() + 1).padStart(2, '0')}-01`;

  try {
    const [vh, vm, inv, cli, crit, cc] = await Promise.all([
      q(`SELECT COALESCE(SUM(total),0) t,COUNT(*) c FROM ventas
         WHERE DATE(fecha AT TIME ZONE 'America/Guatemala')=$1 AND estado!='CANCEL'`, [hoy]),
      q(`SELECT COALESCE(SUM(total),0) t,COUNT(*) c FROM ventas
         WHERE DATE(fecha AT TIME ZONE 'America/Guatemala')>=$1 AND estado!='CANCEL'`, [mesInicio]),
      q(`SELECT COALESCE(SUM(p.precio_compra*i.stock_actual),0) v, COUNT(DISTINCT p.id) n
         FROM inventario i JOIN productos p ON p.id=i.producto_id WHERE p.activo=true`),
      q(`SELECT COUNT(*) c FROM clientes WHERE activo=true`),
      q(`SELECT COUNT(*) c FROM inventario i JOIN productos p ON p.id=i.producto_id
         WHERE i.stock_actual<=i.stock_minimo AND p.activo=true`),
      q(`SELECT COALESCE(SUM(monto_total - COALESCE(monto_pagado,0)),0) s
         FROM cuentas_cobrar WHERE estado IN ('pendiente','parcial','vencida')`),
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
    const { rows } = await q(`
      SELECT DATE(fecha AT TIME ZONE 'America/Guatemala') AS fecha,
             COALESCE(SUM(total),0) total, COUNT(*) cant
      FROM ventas
      WHERE fecha AT TIME ZONE 'America/Guatemala' >= NOW() AT TIME ZONE 'America/Guatemala' - INTERVAL '30 days'
        AND estado!='CANCEL'
      GROUP BY 1 ORDER BY 1`);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/dashboard/top-productos
router.get('/top-productos', auth, async (req, res) => {
  try {
    const { rows } = await q(`
      SELECT p.nombre, SUM(dv.cantidad) unidades, SUM(dv.subtotal) ingresos
      FROM detalle_ventas dv
      JOIN productos p ON p.id=dv.producto_id
      JOIN ventas v ON v.id=dv.venta_id
      WHERE v.estado='FINALIZED'
        AND v.fecha AT TIME ZONE 'America/Guatemala' >= NOW() AT TIME ZONE 'America/Guatemala' - INTERVAL '30 days'
        AND p.activo=true
      GROUP BY p.id, p.nombre
      ORDER BY ingresos DESC
      LIMIT 5`);
    res.json(rows);
  } catch (e) { err(res, e); }
});

// GET /api/dashboard/actividad
router.get('/actividad', auth, async (req, res) => {
  try {
    const { rows } = await q(`
      SELECT a.*, u.nombre usuario_nombre
      FROM actividad_log a
      LEFT JOIN usuarios u ON u.id=a.usuario_id
      ORDER BY a.created_at DESC
      LIMIT 20`);
    res.json(rows);
  } catch (e) { err(res, e); }
});

module.exports = router;
