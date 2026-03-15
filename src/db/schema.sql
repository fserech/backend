-- ================================================================
--  AGROSERVICIO EL TRIUNFO — Esquema Completo PostgreSQL 15+
-- ================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- USUARIOS
CREATE TABLE IF NOT EXISTS usuarios (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(120) NOT NULL,
  username      VARCHAR(60)  NOT NULL UNIQUE,
  email         VARCHAR(120),
  password_hash TEXT         NOT NULL,
  rol           VARCHAR(30)  NOT NULL DEFAULT 'vendedor'
                  CHECK (rol IN ('admin','supervisor','vendedor','bodeguero','contador')),
  activo        BOOLEAN      NOT NULL DEFAULT TRUE,
  ultimo_acceso TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- SUCURSALES
CREATE TABLE IF NOT EXISTS sucursales (
  id         SERIAL PRIMARY KEY,
  nombre     VARCHAR(100) NOT NULL,
  direccion  TEXT,
  telefono   VARCHAR(20),
  email      VARCHAR(120),
  activa     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CATEGORÍAS
CREATE TABLE IF NOT EXISTS categorias (
  id          SERIAL PRIMARY KEY,
  nombre      VARCHAR(80) NOT NULL UNIQUE,
  descripcion TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PRODUCTOS
CREATE TABLE IF NOT EXISTS productos (
  id            SERIAL PRIMARY KEY,
  codigo        VARCHAR(30) UNIQUE,
  nombre        VARCHAR(150) NOT NULL,
  descripcion   TEXT,
  categoria_id  INT  NOT NULL REFERENCES categorias(id),
  precio_compra NUMERIC(12,2) NOT NULL CHECK (precio_compra >= 0),
  precio_venta  NUMERIC(12,2) NOT NULL CHECK (precio_venta  >= 0),
  unidad_medida VARCHAR(30) NOT NULL DEFAULT 'unidad',
  imagen_url    TEXT,
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INVENTARIO
CREATE TABLE IF NOT EXISTS inventario (
  id                   SERIAL PRIMARY KEY,
  producto_id          INT NOT NULL UNIQUE REFERENCES productos(id),
  sucursal_id          INT REFERENCES sucursales(id),
  stock_actual         NUMERIC(12,3) NOT NULL DEFAULT 0,
  stock_minimo         NUMERIC(12,3) NOT NULL DEFAULT 0,
  stock_maximo         NUMERIC(12,3) NOT NULL DEFAULT 9999,
  ubicacion_bodega     VARCHAR(60),
  ultima_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- MOVIMIENTOS INVENTARIO
CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id             SERIAL PRIMARY KEY,
  producto_id    INT NOT NULL REFERENCES productos(id),
  tipo           VARCHAR(10) NOT NULL CHECK (tipo IN ('entrada','salida','ajuste')),
  cantidad       NUMERIC(12,3) NOT NULL,
  stock_anterior NUMERIC(12,3),
  stock_nuevo    NUMERIC(12,3),
  motivo         TEXT,
  referencia     VARCHAR(30),
  usuario_id     INT REFERENCES usuarios(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CLIENTES
CREATE TABLE IF NOT EXISTS clientes (
  id             SERIAL PRIMARY KEY,
  nombre         VARCHAR(150) NOT NULL,
  tipo           VARCHAR(20) NOT NULL DEFAULT 'individual'
                   CHECK (tipo IN ('individual','empresa','cooperativa','finca','otro')),
  nit            VARCHAR(20),
  cui            VARCHAR(20),
  telefono       VARCHAR(20),
  email          VARCHAR(120),
  direccion      TEXT,
  municipio      VARCHAR(80),
  departamento   VARCHAR(60),
  credito_maximo NUMERIC(12,2) NOT NULL DEFAULT 0,
  dias_credito   INT           NOT NULL DEFAULT 0,
  notas          TEXT,
  activo         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- VENTAS
CREATE TABLE IF NOT EXISTS ventas (
  id             SERIAL PRIMARY KEY,
  numero_factura VARCHAR(20) NOT NULL UNIQUE,
  cliente_id     INT  REFERENCES clientes(id),
  sucursal_id    INT  REFERENCES sucursales(id),
  usuario_id     INT  NOT NULL REFERENCES usuarios(id),
  subtotal       NUMERIC(12,2) NOT NULL DEFAULT 0,
  descuento      NUMERIC(12,2) NOT NULL DEFAULT 0,
  iva            NUMERIC(12,2) NOT NULL DEFAULT 0,
  total          NUMERIC(12,2) NOT NULL DEFAULT 0,
  estado         VARCHAR(15) NOT NULL DEFAULT 'PENDING'
                   CHECK (estado IN ('PENDING','IN_PROCESS','FINALIZED','CANCEL')),
  metodo_pago    VARCHAR(20) NOT NULL DEFAULT 'efectivo'
                   CHECK (metodo_pago IN ('efectivo','tarjeta','credito','transferencia','cheque')),
  observaciones  TEXT,
  fecha          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- DETALLE VENTAS
CREATE TABLE IF NOT EXISTS detalle_ventas (
  id              SERIAL PRIMARY KEY,
  venta_id        INT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
  producto_id     INT NOT NULL REFERENCES productos(id),
  cantidad        NUMERIC(12,3) NOT NULL,
  precio_unitario NUMERIC(12,2) NOT NULL,
  descuento       NUMERIC(12,2) NOT NULL DEFAULT 0,
  subtotal        NUMERIC(12,2) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PROVEEDORES
CREATE TABLE IF NOT EXISTS proveedores (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(150) NOT NULL,
  razon_social  VARCHAR(150),
  nit           VARCHAR(20),
  contacto      VARCHAR(100),
  telefono      VARCHAR(20),
  email         VARCHAR(120),
  direccion     TEXT,
  departamento  VARCHAR(60),
  categoria     VARCHAR(60),
  plazo_credito INT NOT NULL DEFAULT 0,
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ÓRDENES DE COMPRA
CREATE TABLE IF NOT EXISTS ordenes_compra (
  id              SERIAL PRIMARY KEY,
  numero_orden    VARCHAR(20) NOT NULL UNIQUE,
  proveedor_id    INT NOT NULL REFERENCES proveedores(id),
  sucursal_id     INT REFERENCES sucursales(id),
  usuario_id      INT NOT NULL REFERENCES usuarios(id),
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
  iva             NUMERIC(12,2) NOT NULL DEFAULT 0,
  total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  estado          VARCHAR(15) NOT NULL DEFAULT 'pendiente'
                    CHECK (estado IN ('pendiente','aprobada','en_transito','recibida','cancelada')),
  observaciones   TEXT,
  fecha           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_entrega   DATE,
  fecha_recepcion TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- DETALLE ÓRDENES COMPRA
CREATE TABLE IF NOT EXISTS detalle_ordenes_compra (
  id              SERIAL PRIMARY KEY,
  orden_id        INT NOT NULL REFERENCES ordenes_compra(id) ON DELETE CASCADE,
  producto_id     INT NOT NULL REFERENCES productos(id),
  cantidad        NUMERIC(12,3) NOT NULL,
  precio_unitario NUMERIC(12,2) NOT NULL,
  subtotal        NUMERIC(12,2) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CUENTAS POR COBRAR
CREATE TABLE IF NOT EXISTS cuentas_cobrar (
  id          SERIAL PRIMARY KEY,
  venta_id    INT NOT NULL REFERENCES ventas(id),
  cliente_id  INT NOT NULL REFERENCES clientes(id),
  monto_total NUMERIC(12,2) NOT NULL,
  monto_pagado NUMERIC(12,2) NOT NULL DEFAULT 0,
  saldo       NUMERIC(12,2) GENERATED ALWAYS AS (monto_total - monto_pagado) STORED,
  fecha_vence DATE,
  estado      VARCHAR(15) NOT NULL DEFAULT 'pendiente'
                CHECK (estado IN ('pendiente','parcial','pagada','vencida')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PAGOS (abonos)
CREATE TABLE IF NOT EXISTS pagos (
  id            SERIAL PRIMARY KEY,
  cuenta_id     INT NOT NULL REFERENCES cuentas_cobrar(id),
  monto         NUMERIC(12,2) NOT NULL,
  metodo_pago   VARCHAR(20) NOT NULL DEFAULT 'efectivo',
  referencia    VARCHAR(60),
  usuario_id    INT REFERENCES usuarios(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CONFIGURACIÓN DEL SISTEMA
CREATE TABLE IF NOT EXISTS configuracion (
  id            SERIAL PRIMARY KEY,
  clave         VARCHAR(80) NOT NULL UNIQUE,
  valor         TEXT NOT NULL,
  descripcion   TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- LOG DE ACTIVIDAD
CREATE TABLE IF NOT EXISTS actividad_log (
  id          SERIAL PRIMARY KEY,
  tipo        VARCHAR(40) NOT NULL,
  descripcion TEXT        NOT NULL,
  entidad     VARCHAR(40),
  entidad_id  INT,
  monto       NUMERIC(12,2),
  usuario_id  INT REFERENCES usuarios(id),
  ip          VARCHAR(45),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── ÍNDICES ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_ventas_fecha        ON ventas(fecha DESC);
CREATE INDEX IF NOT EXISTS idx_ventas_cliente       ON ventas(cliente_id);
CREATE INDEX IF NOT EXISTS idx_ventas_estado        ON ventas(estado);
CREATE INDEX IF NOT EXISTS idx_ventas_sucursal      ON ventas(sucursal_id);
CREATE INDEX IF NOT EXISTS idx_detalle_venta_id     ON detalle_ventas(venta_id);
CREATE INDEX IF NOT EXISTS idx_detalle_producto     ON detalle_ventas(producto_id);
CREATE INDEX IF NOT EXISTS idx_mov_producto         ON movimientos_inventario(producto_id);
CREATE INDEX IF NOT EXISTS idx_mov_fecha            ON movimientos_inventario(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ordenes_proveedor    ON ordenes_compra(proveedor_id);
CREATE INDEX IF NOT EXISTS idx_ordenes_estado       ON ordenes_compra(estado);
CREATE INDEX IF NOT EXISTS idx_productos_categoria  ON productos(categoria_id);
CREATE INDEX IF NOT EXISTS idx_inventario_stock     ON inventario(stock_actual);
CREATE INDEX IF NOT EXISTS idx_cuentas_cliente      ON cuentas_cobrar(cliente_id);
CREATE INDEX IF NOT EXISTS idx_cuentas_estado       ON cuentas_cobrar(estado);
CREATE INDEX IF NOT EXISTS idx_actividad_fecha      ON actividad_log(created_at DESC);

-- ── TRIGGER updated_at ───────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;

DO $$ DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ventas','productos','clientes','proveedores','ordenes_compra','cuentas_cobrar','usuarios']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_upd ON %s; CREATE TRIGGER trg_%s_upd BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at()', t, t, t, t);
  END LOOP;
END $$;

-- ================================================================
--  SEED DATA
-- ================================================================

-- Categorías
INSERT INTO categorias (nombre, descripcion) VALUES
  ('Fertilizante',  'Abonos y nutrientes para cultivos'),
  ('Herbicida',     'Control de malezas y hierbas'),
  ('Fungicida',     'Control de enfermedades fúngicas'),
  ('Insecticida',   'Control de plagas de insectos'),
  ('Semilla',       'Semillas certificadas y mejoradas'),
  ('Herramienta',   'Herramientas agrícolas manuales'),
  ('Equipo',        'Equipos de aspersión y riego'),
  ('Veterinaria',   'Productos de uso veterinario y animal')
ON CONFLICT DO NOTHING;

-- Sucursales
INSERT INTO sucursales (nombre, direccion, telefono, email) VALUES
  ('San Marcos Centro', 'Km 142 Ruta Nacional 1, San Marcos, Guatemala', '7762-4411', 'sanmarcos@agrotriunfo.gt'),
  ('Quetzaltenango',    'Av. Las Américas 3-50 Z.3, Xela',              '7761-0022', 'xela@agrotriunfo.gt'),
  ('Huehuetenango',     'Calle Principal 5-18, Huehuetenango',           '7764-3391', 'huehue@agrotriunfo.gt')
ON CONFLICT DO NOTHING;

-- ================================================================
-- USUARIOS — Los hashes se generan con setup.js (Node.js + bcryptjs)
-- NO usar este bloque directamente. Ejecutar: node setup.js
-- ================================================================
-- Insertar usuarios con hash temporal (setup.js lo reemplaza con bcrypt real)
-- Hash temporal = '$2b$12$PLACEHOLDER' solo para evitar error de NOT NULL
-- setup.js sobreescribirá estos valores con hashes bcrypt correctos.
INSERT INTO usuarios (nombre, username, email, password_hash, rol) VALUES
  ('Carlos Triunfo Admin',   'admin',      'admin@agrotriunfo.gt',      'CAMBIAR_CON_SETUP_JS', 'admin'),
  ('Ana García Supervisora', 'supervisor', 'supervisor@agrotriunfo.gt', 'CAMBIAR_CON_SETUP_JS', 'supervisor'),
  ('José Ventas',            'vendedor',   'vendedor@agrotriunfo.gt',   'CAMBIAR_CON_SETUP_JS', 'vendedor'),
  ('María Bodega',           'bodeguero',  'bodega@agrotriunfo.gt',     'CAMBIAR_CON_SETUP_JS', 'bodeguero')
ON CONFLICT (username) DO NOTHING;

-- Productos
INSERT INTO productos (codigo, nombre, descripcion, categoria_id, precio_compra, precio_venta, unidad_medida) VALUES
  ('P-001','Glifosato 480 SL',       'Herbicida sistémico post-emergente',    (SELECT id FROM categorias WHERE nombre='Herbicida'),    95.00, 125.00, 'Litro'),
  ('P-002','Urea 46%',               'Fertilizante nitrogenado granulado',    (SELECT id FROM categorias WHERE nombre='Fertilizante'), 220.00, 280.00, 'Quintal'),
  ('P-003','Semilla Maíz B-818',     'Semilla híbrida certificada',           (SELECT id FROM categorias WHERE nombre='Semilla'),     340.00, 450.00, 'Libra'),
  ('P-004','Mancozeb 80 WP',         'Fungicida protectante de contacto',     (SELECT id FROM categorias WHERE nombre='Fungicida'),    72.00,  95.00, 'Kilogramo'),
  ('P-005','Fertilizante 15-15-15',  'Triple 15 granulado',                   (SELECT id FROM categorias WHERE nombre='Fertilizante'), 245.00, 320.00, 'Quintal'),
  ('P-006','Cipermetrina 25 EC',     'Insecticida piretroide',                (SELECT id FROM categorias WHERE nombre='Insecticida'),  88.00, 115.00, 'Litro'),
  ('P-007','Herbicida 2,4-D Amina',  'Herbicida selectivo hoja ancha',        (SELECT id FROM categorias WHERE nombre='Herbicida'),    55.00,  75.00, 'Litro'),
  ('P-008','Metalaxil + Mancozeb',   'Fungicida sistémico + contacto',        (SELECT id FROM categorias WHERE nombre='Fungicida'),   165.00, 215.00, 'Kilogramo'),
  ('P-009','DAP 18-46-0',            'Fosfato diamónico granulado',           (SELECT id FROM categorias WHERE nombre='Fertilizante'), 310.00, 395.00, 'Quintal'),
  ('P-010','Semilla Frijol ICTA',    'Frijol negro mejorado ICTA Ligero',     (SELECT id FROM categorias WHERE nombre='Semilla'),     280.00, 360.00, 'Libra'),
  ('P-011','Imidacloprid 350 SC',    'Insecticida sistémico',                 (SELECT id FROM categorias WHERE nombre='Insecticida'), 145.00, 190.00, 'Litro'),
  ('P-012','Machete Bellota 22"',    'Machete agrícola acero inoxidable',     (SELECT id FROM categorias WHERE nombre='Herramienta'),  65.00,  95.00, 'Unidad')
ON CONFLICT DO NOTHING;

-- Inventario
INSERT INTO inventario (producto_id, sucursal_id, stock_actual, stock_minimo, stock_maximo, ubicacion_bodega)
SELECT p.id, 1, v.stock, v.smin, v.smax, v.ubi FROM productos p
JOIN (VALUES
  ('P-001',  2, 20, 100,'Bodega A-3'),('P-002',  8, 15,  80,'Bodega B-1'),
  ('P-003', 12, 25, 200,'Bodega C-2'),('P-004',  3, 20, 100,'Bodega A-1'),
  ('P-005', 42, 20, 150,'Bodega B-2'),('P-006',  6, 10,  60,'Bodega A-2'),
  ('P-007', 38, 15,  80,'Bodega A-4'),('P-008', 14, 10,  60,'Bodega A-5'),
  ('P-009', 25, 15,  80,'Bodega B-3'),('P-010', 18, 20, 150,'Bodega C-1'),
  ('P-011',  9, 10,  50,'Bodega A-6'),('P-012', 45,  5, 100,'Bodega D-1')
) AS v(codigo, stock, smin, smax, ubi) ON p.codigo = v.codigo
ON CONFLICT DO NOTHING;

-- Clientes
INSERT INTO clientes (nombre, tipo, nit, telefono, email, departamento, municipio, credito_maximo, dias_credito) VALUES
  ('Cooperativa Xela',      'cooperativa', '5584229-1','5584-2291','xela@coop.gt',         'Quetzaltenango', 'Quetzaltenango', 50000, 30),
  ('Agro Santa Ana SA',     'empresa',     '4472883-1','4472-8831', NULL,                  'San Marcos',     'San Marcos',     30000, 15),
  ('Mario Pérez González',  'individual',  '3302441-8','3302-4418', NULL,                  'Huehuetenango',  'Huehuetenango',   5000,  0),
  ('Finca El Roble',        'finca',       '5518669-0','5518-6690', NULL,                  'Alta Verapaz',   'Cobán',          15000, 30),
  ('Juan García Morales',   'individual',  '4491332-7','4491-3327', NULL,                  'Chiquimula',     'Chiquimula',      3000,  0),
  ('Agropecuaria Ixquiché', 'empresa',     '7762441-2','7762-4412','ixquiche@agro.gt',     'Quiché',         'Santa Cruz',     20000, 30),
  ('Cooperativa Mam',       'cooperativa', '6612334-0','6612-3340', NULL,                  'San Marcos',     'Tajumulco',      40000, 45)
ON CONFLICT DO NOTHING;

-- Proveedores
INSERT INTO proveedores (nombre, razon_social, nit, contacto, telefono, email, categoria, plazo_credito) VALUES
  ('Fertilizantes del Sur SA','Fertilizantes del Sur S.A.','2368441-1','Ing. Carlos Morales','2368-4411','cmorales@fertisur.gt','Fertilizantes', 30),
  ('Agroquímicos Nacionales', 'Agroquímicos Nacionales SA','5584229-1','Lic. Sandra Tzoy',  '5584-2291','stzoy@agroquim.gt',  'Plaguicidas',   15),
  ('Semillas Mejoradas GT',   'Semillas Mejoradas GT SA',  '4472338-0','Dr. Roberto Lima',  '4472-3380','rlima@semillas.gt',  'Semillas',      45),
  ('Herramientas Agrícolas HB','HB Distribuciones SA',     '3301882-9','Sr. Pedro Ajú',     '3301-8829', NULL,               'Herramientas',   0),
  ('Bayer CropScience GT',    'Bayer de Guatemala SA',     '1234567-8','Ing. Lisa Morga',   '2261-5500','lmorga@bayer.com',  'Agroquímicos',  30)
ON CONFLICT DO NOTHING;

-- Configuración
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('empresa_nombre',    'Agroservicio El Triunfo',         'Nombre comercial'),
  ('empresa_nit',       '1234567-8',                       'NIT de la empresa'),
  ('empresa_direccion', 'Km 142, San Marcos, Guatemala',   'Dirección principal'),
  ('empresa_telefono',  '7762-4411',                       'Teléfono principal'),
  ('empresa_email',     'info@agrotriunfo.gt',             'Correo electrónico'),
  ('iva_porcentaje',    '12',                              'Porcentaje de IVA'),
  ('descuento_maximo',  '15',                              'Descuento máximo permitido (%)'),
  ('moneda',            'GTQ',                             'Moneda del sistema'),
  ('dias_credito',      '30',                              'Días crédito por defecto'),
  ('metodo_valuacion',  'PEPS',                            'Método valoración inventario')
ON CONFLICT DO NOTHING;
