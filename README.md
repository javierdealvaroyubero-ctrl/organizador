# Organizador personal con IA

Aplicación de organización personal: calendario semanal, objetivos, estudios, entrenamientos y un asistente de IA conectado a la app.

- Análisis y arquitectura: [`docs/fase-1-analisis-y-arquitectura.md`](docs/fase-1-analisis-y-arquitectura.md)
- Prototipo de interfaz aprobado como referencia de diseño: https://claude.ai/artifact/DLmfsMeerBAkDd8k1wSmT9

## Estado

| Fase | Estado |
|---|---|
| 1. Estructura y diseño | Hecha: navegación, diseño, base de datos, calendario semanal (solo lectura), tareas, configuración, datos de demostración y pruebas |
| 2. Calendario y planificación | Hecha, pendiente de tu aprobación: vistas de día, semana, mes y año; crear, arrastrar y cambiar la duración; series en varios días con «solo este día» o «este y los siguientes»; festivos; viajes; planificador semanal; disponibilidad; deshacer |
| 3. Objetivos | Pendiente |
| 4. Estudios | Pendiente |
| 5. Entrenamientos | Pendiente |
| 6. Asistente de IA | Pendiente |
| 7. Pruebas y mejoras | Pendiente |

> Publicada en **https://organizador-9vhkez.vercel.app**. Pide correo y contraseña y es de una sola persona. En local no hay inicio de sesión.

## En el móvil

Abre el enlace y añádela a la pantalla de inicio; se abre a pantalla completa, con su icono, como una app:
- **iPhone (Safari):** botón Compartir → «Añadir a pantalla de inicio».
- **Android (Chrome):** menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio».

## Tecnología

Next.js 15 (React 19, TypeScript) · Tailwind CSS 4 · PostgreSQL + Drizzle ORM · Zod · Vitest · Playwright.

## Cómo arrancarla en local

Requisitos: Node 22, pnpm y PostgreSQL 16.

```bash
cp .env.example .env          # ajusta DATABASE_URL si hace falta
pnpm install
pnpm db:migrate               # crea las tablas
pnpm dev                      # http://localhost:3000
```

La app empieza vacía. Para verla con datos, ve a **Configuración → Datos → Cargar datos de demostración**. Se borran con el botón de al lado, sin tocar lo que hayas creado tú.

## Publicarla (Vercel + Supabase)

1. En [vercel.com](https://vercel.com), entra con GitHub e importa este repositorio (rama `main`).
2. En el proyecto de Vercel, pestaña **Storage**: crea una base de datos **Supabase** (región de París o Fráncfort) y conéctala al proyecto. La integración pone sola las variables (`POSTGRES_URL`, `NEXT_PUBLIC_SUPABASE_URL`, las claves…).
3. Vuelve a publicar (**Deployments → Redeploy**). Al publicar se aplican las migraciones (`scripts/migrate.mjs`).
4. Abre la app: la primera vez pide crear la cuenta con el **código de activación**. En el proyecto solo está su huella (`src/app/login/setup-code.ts`); se puede cambiar con la variable `SETUP_CODE`.

Para publicar una versión nueva desde la terminal: `vercel deploy --prod` (proyecto `organizador-9vhkez`, equipo `javier-075a`).

Sin inicio de sesión configurado, la app publicada no se abre. La comprobación `/api/salud` dice si la app llega a la base de datos.

## Pruebas

```bash
pnpm test        # lógica y servicios: series, excepciones, conflictos, festivos, planificador, deshacer
pnpm test:e2e    # interfaz en escritorio (1440×900) y móvil (Pixel 7)
pnpm lint && pnpm typecheck
```

Cada tipo de prueba usa su propia base de datos, que se vacía al empezar:
- `pnpm test` → `organizador_unit` (configurable con `UNIT_DATABASE_URL`)
- `pnpm test:e2e` → `organizador_test` (configurable con `TEST_DATABASE_URL`)

Créalas una vez con el mismo usuario que la principal, por ejemplo `createdb -O organizador organizador_unit`.

## Estructura

```
src/
  app/            pantallas (una carpeta por apartado) y acciones del servidor (actions.ts, calendar-actions.ts)
  components/     navegación, tareas, formularios
    calendar/     calendario: rejilla de día y semana, mes, año, detalle, nueva actividad, planificador
  db/             esquema de la base de datos y datos de demostración
  lib/            fechas, motor de series recurrentes y conflictos, planificador, colores, consultas
  server/         servicios: la única vía para cambiar el calendario (los usará también el asistente de IA)
drizzle/          migraciones SQL
e2e/              pruebas de interfaz
```

Reglas de diseño del código:
- La interfaz no habla con la base de datos: usa acciones del servidor validadas con Zod.
- Las series recurrentes guardan la regla; las ocurrencias se calculan (`src/lib/occurrences.ts`). Cancelar o cambiar un día crea una excepción, no toca la serie.
- Los solapes nunca se borran: se marcan como conflicto.
- Todo dato de demostración lleva `is_demo = true`.
- Los cambios del calendario pasan por `src/server/calendar.ts`: validan, guardan en una transacción, avisan de los solapes y anotan el cambio en `change_log` para poder deshacerlo. En la Fase 6 el asistente usará estas mismas funciones, no la base de datos directamente.
- Toda tabla nueva debe activar RLS en su migración (en Supabase, sin RLS se podría leer con la clave pública). La prueba `src/server/security.test.ts` lo comprueba.
- La app es de una sola persona: su cuenta lleva la marca `app_metadata.organizador = "owner"`, que solo se pone al crearla con el código de activación. Cualquier otra cuenta no tiene acceso.
- Un festivo cancela solo las clases (categoría «Colegio») de sus días, también las que se creen después (`src/server/holidays.ts`). Quitarlo las recupera.
- Tras guardar, la pantalla se actualiza con `revalidatePath` en la acción y `useSettle` en el cliente. `useSettle` evita un fallo de React 19.1 por el que el cambio a veces no se veía hasta el siguiente clic ([facebook/react#35399](https://github.com/facebook/react/issues/35399)); se puede quitar cuando la versión de React incluya el arreglo.
