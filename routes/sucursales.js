
const router = require('express').Router();
const { q }  = require('../db/pool');
const { auth } = require('../middleware/auth');
const { err }  = require('../middleware/helpers');

// GET /api/sucursales
router.get('/', auth, async (req, res) => {
  try {
    const { rows } = await q('SELECT * FROM sucursales WHERE activa=true ORDER BY nombre');
    res.json(rows);
  } catch (e) { err(res, e); }
});

module.exports = router;
