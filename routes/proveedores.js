
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role }       = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

// GET /api/proveedores
router.get('/', auth, async (req, res) => {
  const { buscar } = req.query;
  const conds = ['p.activo=true'], params = []; let i = 1;
  if (buscar) { conds.push(`(p.nombre ILIKE $${i} OR p.nit ILIKE $${i})`); params.push('%' + buscar + '%'); i++; }
  try {
    const { rows } = await q(`
      SELECT p.*, COALESCE(SUM(oc.total),0) compras_totales, COUNT(oc.id) num_ordenes
      FROM proveedores p LEFT JOIN ordenes_compra oc ON oc.proveedor_id=p.id
      WHERE ${conds.join(' AND ')} GROUP BY p.id ORDER BY compras_totales DESC`, params);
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
    await logActivity('PROVEEDOR_ELIMINADO', `Proveedor ID ${req.params.id} desactivado`, 'proveedores', +req.params.id, null, req.user.id);
    res.json({ message: 'Proveedor desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
