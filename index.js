/**
 * AGROSERVICIO EL TRIUNFO — Punto de entrada
 */
require('dotenv').config();
const express  = require('express');
const cors     = require('cors');
const helmet   = require('helmet');
const morgan   = require('morgan');
const rateLimit = require('express-rate-limit');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Middlewares globales ──────────────────────────────────
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:4200' }));
app.use(express.json({ limit: '10mb' }));
app.use(morgan('dev'));
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, max: 500 }));

// ── Rutas ─────────────────────────────────────────────────
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/usuarios',      require('./routes/usuarios'));
app.use('/api/dashboard',     require('./routes/dashboard'));
app.use('/api/categorias',    require('./routes/categorias'));
app.use('/api/sucursales',    require('./routes/sucursales'));
app.use('/api/productos',     require('./routes/productos'));
app.use('/api/inventario',    require('./routes/inventario'));
app.use('/api/clientes',      require('./routes/clientes'));
app.use('/api/ventas',        require('./routes/ventas'));
app.use('/api/proveedores',   require('./routes/proveedores'));
app.use('/api/compras',       require('./routes/compras'));
app.use('/api/cuentas-cobrar',require('./routes/cuentasCobrar'));
app.use('/api/reportes',      require('./routes/reportes'));
app.use('/api/configuracion', require('./routes/configuracion'));

app.listen(PORT, () =>
  console.log(`\n🌱 Agroservicio El Triunfo API — Puerto ${PORT}\n`)
);

module.exports = app;
