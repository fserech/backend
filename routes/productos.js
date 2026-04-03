
const router = require('express').Router();
const { pool, q } = require('../db/pool');
const { auth, role }       = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/productos
router.get('/', auth, async (req, res) => {
  const { buscar, categoria, activo = 'true', page = 1, limit = 50 } = req.query;
  const conds = ['p.activo=$1'], params = [activo === 'true']; let i = 2;
  if (buscar)    { conds.push(`(p.nombre ILIKE $${i} OR p.codigo ILIKE $${i})`); params.push('%' + buscar + '%'); i++; }
  if (categoria) { conds.push(`p.categoria_id=$${i++}`); params.push(+categoria); }
  try {
    const { rows } = await q(`
      SELECT p.*,c.nombre cat_nombre,
             i.stock_actual,i.stock_minimo,i.stock_maximo,i.ubicacion_bodega,
             ROUND((p.precio_venta-p.precio_compra)/NULLIF(p.precio_compra,0)*100,2) margen,
             CASE WHEN i.stock_actual<=0 THEN 'sin_stock'
                  WHEN i.stock_actual<=i.stock_minimo THEN 'critico'
                  WHEN i.stock_actual<=i.stock_minimo*1.5 THEN 'bajo' ELSE 'normal' END estado_stock
      FROM productos p JOIN categorias c ON c.id=p.categoria_id
      LEFT JOIN inventario i ON i.producto_id=p.id
      WHERE ${conds.join(' AND ')} ORDER BY p.nombre LIMIT $${i++} OFFSET $${i++}`,
      [...params, +limit, (+page - 1) * +limit]);
    const cnt = await q(`SELECT COUNT(*) FROM productos p WHERE ${conds.join(' AND ')}`, params);
    res.json({ data: rows, total: +cnt.rows[0].count, page: +page, limit: +limit });
  } catch (e) { err(res, e, 'Error productos'); }
});

// GET /api/productos/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const { rows } = await q(`
      SELECT p.*,c.nombre cat_nombre,i.stock_actual,i.stock_minimo,i.stock_maximo,i.ubicacion_bodega
      FROM productos p JOIN categorias c ON c.id=p.categoria_id
      LEFT JOIN inventario i ON i.producto_id=p.id
      WHERE p.id=$1`, [req.params.id]);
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
    await logActivity('PRODUCTO_CREADO', `Producto "${nombre}" creado`, 'productos', pr.rows[0].id, null, req.user.id);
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
    await logActivity('PRODUCTO_ELIMINADO', `Producto ID ${req.params.id} desactivado`, 'productos', +req.params.id, null, req.user.id);
    res.json({ message: 'Producto desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
