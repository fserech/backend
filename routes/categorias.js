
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
