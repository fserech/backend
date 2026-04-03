
const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'agroservicio_triunfo',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: 20,
});

/** Shorthand para queries parametrizados */
const q = (sql, params) => pool.query(sql, params);

module.exports = { pool, q };
