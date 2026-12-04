#!/bin/sh
# Uma instância PostgreSQL, uma base de dados e um utilizador por serviço.
# Cada serviço só tem acesso aos seus próprios dados.
set -eu

create() {
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE USER $1 WITH PASSWORD '$2';
CREATE DATABASE $1 OWNER $1;
REVOKE ALL ON DATABASE $1 FROM PUBLIC;
SQL
}

create atlas_core "$CORE_DB_PASSWORD"
create atlas_notifications "$NOTIFICATIONS_DB_PASSWORD"
create keycloak "$KEYCLOAK_DB_PASSWORD"
