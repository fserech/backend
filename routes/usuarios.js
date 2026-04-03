
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { q }  = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/usuarios
router.get('/', auth, role('admin'), async (req, res) => {
  try {
    const { rows } = await q(
      'SELECT id,nombre,username,email,rol,activo,ultimo_acceso,created_at FROM usuarios WHERE activo=true ORDER BY nombre'
    );
    res.json(rows);
  } catch (e) { err(res, e); }
});

// POST /api/usuarios
router.post('/', auth, role('admin'), async (req, res) => {
  const { nombre, username, email, password, rol = 'vendedor' } = req.body;
  if (!nombre || !username || !password)
    return res.status(400).json({ error: 'nombre, username y password requeridos' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await q(
      'INSERT INTO usuarios (nombre,username,email,password_hash,rol) VALUES ($1,$2,$3,$4,$5) RETURNING id,nombre,username,email,rol',
      [nombre, username, email, hash, rol]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    e.code === '23505'
      ? res.status(409).json({ error: 'El username ya existe' })
      : err(res, e, 'Error creando usuario');
  }
});

// PUT /api/usuarios/:id
router.put('/:id', auth, role('admin'), async (req, res) => {
  const { nombre, email, rol, activo } = req.body;
  try {
    const { rows } = await q(
      'UPDATE usuarios SET nombre=$1,email=$2,rol=$3,activo=$4,updated_at=NOW() WHERE id=$5 RETURNING id,nombre,email,rol,activo',
      [nombre, email, rol, activo, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(rows[0]);
  } catch (e) { err(res, e); }
});

// DELETE /api/usuarios/:id  (soft delete)
router.delete('/:id', auth, role('admin'), async (req, res) => {
  try {
    if (+req.params.id === req.user.id)
      return res.status(400).json({ error: 'No puedes eliminar tu propio usuario' });
    const { rows } = await q(
      'UPDATE usuarios SET activo=false, updated_at=NOW() WHERE id=$1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ message: 'Usuario desactivado' });
  } catch (e) { err(res, e); }
});

module.exports = router;
