
const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { q }   = require('../db/pool');
const { auth }        = require('../middleware/auth');
const { err, logActivity } = require('../middleware/helpers');

const JWT = process.env.JWT_SECRET || 'agrotriunfo_2026_secret';

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Credenciales requeridas' });
  try {
    const { rows } = await q(
      'SELECT * FROM usuarios WHERE username=$1 AND activo=true',
      [username]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash)))
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });

    await q('UPDATE usuarios SET ultimo_acceso=NOW() WHERE id=$1', [rows[0].id]);
    const token = jwt.sign(
      { id: rows[0].id, username: rows[0].username, nombre: rows[0].nombre, rol: rows[0].rol },
      JWT,
      { expiresIn: '10h' }
    );
    await logActivity('LOGIN', 'Inicio de sesión', 'usuarios', rows[0].id, null, rows[0].id);
    res.json({
      token,
      user: { id: rows[0].id, nombre: rows[0].nombre, username: rows[0].username, email: rows[0].email, rol: rows[0].rol },
    });
  } catch (e) { err(res, e, 'Error en autenticación'); }
});

// GET /api/auth/me
router.get('/me', auth, async (req, res) => {
  const { rows } = await q(
    'SELECT id,nombre,username,email,rol,ultimo_acceso FROM usuarios WHERE id=$1',
    [req.user.id]
  );
  res.json(rows[0] || {});
});

// POST /api/auth/cambiar-password
router.post('/cambiar-password', auth, async (req, res) => {
  const { password_actual, password_nuevo } = req.body;
  if (!password_actual || !password_nuevo)
    return res.status(400).json({ error: 'Campos requeridos' });
  try {
    const { rows } = await q('SELECT password_hash FROM usuarios WHERE id=$1', [req.user.id]);
    if (!(await bcrypt.compare(password_actual, rows[0].password_hash)))
      return res.status(401).json({ error: 'Contraseña actual incorrecta' });
    const hash = await bcrypt.hash(password_nuevo, 12);
    await q('UPDATE usuarios SET password_hash=$1,updated_at=NOW() WHERE id=$2', [hash, req.user.id]);
    res.json({ message: 'Contraseña actualizada' });
  } catch (e) { err(res, e); }
});

module.exports = router;
