#!/bin/sh
# Esperar a que PostgreSQL esté disponible
echo "Esperando PostgreSQL..."
until pg_isready -h $DB_HOST -p $DB_PORT -U $DB_USER 2>/dev/null; do
  sleep 1
done
echo "PostgreSQL listo."

# Crear usuarios iniciales si no existen
node setup.js 2>/dev/null || echo "Setup ya ejecutado anteriormente"

# Iniciar servidor
exec node server.js
