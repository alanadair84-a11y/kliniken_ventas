# API de Kliniken CRM

Conecta la app (React en Vercel) con la base `kliniken_crm` del VPS. Devuelve los datos con la
misma forma que la app guardaba en `localStorage` (`vendors`, `clients`, `visits`), y por dentro
los guarda con nombres de campo al estilo Odoo (`partner_id`, `user_id`, `street_name`...).

## Rutas

| Método y ruta | Quién | Para qué |
| --- | --- | --- |
| `GET /health` | cualquiera | ¿La API y la base responden? |
| `GET /auth/profiles` | cualquiera | Perfiles para la pantalla de inicio; `setupNeeded` si no hay usuarios |
| `POST /auth/setup` | solo con base vacía | Crea el primer administrador |
| `POST /auth/login` | cualquiera | `{userId, password}` → `{token, user}` (token válido 30 días) |
| `GET /bootstrap` | sesión | `{me, vendors, clients, visits}` |
| `POST /vendors`, `PUT /vendors/:id` | Admin, Jefe | Alta y edición de usuarios |
| `PUT /vendors/:id/password` | uno mismo, Admin, Jefe | Cambiar contraseña |
| `POST /vendors/:id/transfer-clients` | Admin, Jefe | Pasar todos los clientes a otro vendedor |
| `POST /clients`, `PUT /clients/:id` | sesión | Clientes con `phones[]` y `editHistory[]` |
| `POST /visits`, `PUT /visits/:id` | sesión | Visitas, llamadas y tareas |
| `DELETE /clients` | Admin | "Limpiar base de datos" de Ajustes |
| `POST /import` | Admin | `{code}` con el código de sincronización de la app; no duplica |

Las contraseñas se guardan con bcrypt. Al importar, las que la app tenía en base64 se convierten,
así que cada usuario entra con la misma contraseña de siempre.

## Instalar en el VPS

Ver `../instalar-api.sh`. Escucha solo en `127.0.0.1:3100`; se publica por HTTPS con el proxy del VPS.

## Pruebas

```
PGDATABASE=una_base_desechable PGUSER=... PGPASSWORD=... JWT_SECRET=$(openssl rand -base64 48) npm test
```

¡Ojo! Las pruebas vacían las tablas de la base a la que apuntan: nunca contra `kliniken_crm`.
