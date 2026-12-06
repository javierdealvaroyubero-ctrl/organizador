# Organizador personal con IA

Aplicación de organización personal: calendario semanal, objetivos, estudios, entrenamientos y un asistente de IA conectado a la app.

- Análisis y arquitectura: [`docs/fase-1-analisis-y-arquitectura.md`](docs/fase-1-analisis-y-arquitectura.md)
- Prototipo de interfaz aprobado como referencia de diseño: https://claude.ai/artifact/DLmfsMeerBAkDd8k1wSmT9

## Estado

| Fase | Estado |
|---|---|
| 1. Estructura y diseño | Hecha: navegación, diseño, base de datos, calendario semanal (solo lectura), tareas, configuración, datos de demostración y pruebas |
| 2. Calendario y planificación | Pendiente |
| 3. Objetivos | Pendiente |
| 4. Estudios | Pendiente |
| 5. Entrenamientos | Pendiente |
| 6. Asistente de IA | Pendiente |
| 7. Pruebas y mejoras | Pendiente |

> Todavía no hay inicio de sesión: se añade con Supabase antes de publicar la app en internet. No la despliegues públicamente hasta entonces.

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

## Pruebas

```bash
pnpm test        # lógica: fechas, series recurrentes, excepciones, conflictos
pnpm test:e2e    # interfaz en escritorio (1440×900) y móvil (Pixel 7)
pnpm lint && pnpm typecheck
```

Las pruebas de interfaz usan una base de datos aparte (`organizador_test`, configurable con `TEST_DATABASE_URL`) que se vacía al empezar.

## Estructura

```
src/
  app/            pantallas (una carpeta por apartado) y acciones del servidor (actions.ts)
  components/     navegación, calendario semanal, tareas, formularios
  db/             esquema de la base de datos y datos de demostración
  lib/            fechas, motor de series recurrentes y conflictos, colores, consultas
drizzle/          migraciones SQL
e2e/              pruebas de interfaz
```

Reglas de diseño del código:
- La interfaz no habla con la base de datos: usa acciones del servidor validadas con Zod.
- Las series recurrentes guardan la regla; las ocurrencias se calculan (`src/lib/occurrences.ts`). Cancelar o cambiar un día crea una excepción, no toca la serie.
- Los solapes nunca se borran: se marcan como conflicto.
- Todo dato de demostración lleva `is_demo = true`.
