
const jwt = require('jsonwebtoken');
const JWT  = process.env.JWT_SECRET || 'agrotriunfo_2026_secret';

/** Verifica JWT y adjunta req.user */
const auth = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token requerido' });
  try {
    req.user = jwt.verify(token, JWT);
    next();
  } catch {
    res.status(403).json({ error: 'Token inválido' });
  }
};

/** Verifica que req.user.rol sea uno de los permitidos */
const role = (...roles) => (req, res, next) =>
  roles.includes(req.user.rol)
    ? next()
    : res.status(403).json({ error: 'Sin permisos' });

module.exports = { auth, role };
