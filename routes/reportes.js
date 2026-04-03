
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
      q(`SELECT COUNT(*) t,COALESCE(SUM(total),0) m,COALESCE(AVG(total),0) avg,
                COALESCE(SUM(iva),0) iva,COALESCE(SUM(descuento),0) desc_
         FROM ventas WHERE fecha BETWEEN $1 AND $2 AND estado='FINALIZED'`,
        [desde, hasta + ' 23:59:59']),
      q(`SELECT DATE_TRUNC(${trunc},fecha)::date f,SUM(total) m,COUNT(*) c
         FROM ventas WHERE fecha BETWEEN $1 AND $2 AND estado='FINALIZED' GROUP BY 1 ORDER BY 1`,
        [desde, hasta + ' 23:59:59']),
      q(`SELECT p.nombre,SUM(dv.cantidad) u,SUM(dv.subtotal) i
         FROM detalle_ventas dv JOIN productos p ON p.id=dv.producto_id
         JOIN ventas v ON v.id=dv.venta_id
         WHERE v.estado='FINALIZED' AND v.fecha BETWEEN $1 AND $2
         GROUP BY p.id,p.nombre ORDER BY i DESC LIMIT 10`,
        [desde, hasta + ' 23:59:59']),
      q(`SELECT c.nombre cat,SUM(dv.subtotal) total
         FROM detalle_ventas dv JOIN productos p ON p.id=dv.producto_id
         JOIN categorias c ON c.id=p.categoria_id JOIN ventas v ON v.id=dv.venta_id
         WHERE v.estado='FINALIZED' AND v.fecha BETWEEN $1 AND $2
         GROUP BY c.id,c.nombre ORDER BY total DESC`,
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
      q(`SELECT p.nombre,i.stock_actual,i.stock_minimo,i.stock_minimo-i.stock_actual faltante
         FROM inventario i JOIN productos p ON p.id=i.producto_id
         WHERE i.stock_actual<=i.stock_minimo AND p.activo=true ORDER BY faltante DESC`),
      q(`SELECT c.nombre cat,COUNT(p.id) productos,SUM(i.stock_actual*p.precio_compra) valor
         FROM inventario i JOIN productos p ON p.id=i.producto_id
         JOIN categorias c ON c.id=p.categoria_id WHERE p.activo=true
         GROUP BY c.id,c.nombre ORDER BY valor DESC`),
      q(`SELECT tipo,COUNT(*) c,SUM(cantidad) cant
         FROM movimientos_inventario
         WHERE created_at>=NOW()-INTERVAL '30 days' GROUP BY tipo`),
    ]);
    res.json({ criticos: criticos.rows, valorizado: valorizado.rows, movimientos: movs.rows });
  } catch (e) { err(res, e); }
});

module.exports = router;
