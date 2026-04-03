
const { q } = require('../db/pool');

/** Respuesta de error estandarizada */
const err = (res, e, m = 'Error interno') => {
  console.error(m, e?.message);
  res.status(500).json({ error: m, detail: e?.message });
};

/** Inserta una fila en actividad_log (falla silenciosamente) */
async function logActivity(tipo, desc, entidad, entidad_id, monto, usuario_id) {
  try {
    await q(
      'INSERT INTO actividad_log (tipo,descripcion,entidad,entidad_id,monto,usuario_id) VALUES ($1,$2,$3,$4,$5,$6)',
      [tipo, desc, entidad, entidad_id, monto, usuario_id]
    );
  } catch {}
}

module.exports = { err, logActivity };
