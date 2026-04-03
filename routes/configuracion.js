
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth, role } = require('../middleware/auth');
const { err }        = require('../middleware/helpers');

// GET /api/configuracion
router.get('/', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM configuracion ORDER BY clave');
    res.json(rows);
  } catch (e) { err(res, e); }
});

// PUT /api/configuracion
router.put('/', auth, role('admin'), async (req, res) => {
  const { config } = req.body;
  if (!Array.isArray(config)) return res.status(400).json({ error: 'config debe ser un arreglo' });
  try {
    for (const c of config)
      await q('UPDATE configuracion SET valor=$1,updated_at=NOW() WHERE clave=$2', [c.valor, c.clave]);
    res.json({ message: 'Configuración guardada' });
  } catch (e) { err(res, e); }
});

module.exports = router;
