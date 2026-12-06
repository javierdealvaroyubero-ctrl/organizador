# Organizador personal con IA — Fase 1: análisis y arquitectura

Estado: **diseño acordado; estructura inicial construida y probada, pendiente de tu aprobación para cerrar la Fase 1**.

## Decisiones tomadas (6 dic 2026)
- Datos y alojamiento: **Supabase + Vercel**.
- IA: **API de Claude**.
- Usuario único, en español, con la semana empezando en lunes.
- Calendario: las clases del horario escolar tienen **un color por asignatura** (configurable). El resto de actividades usan el color de su categoría.
- Repositorio: `javierdealvaroyubero-ctrl/organizador`.
 No se ha escrito código de la aplicación real todavía; solo un prototipo navegable de la interfaz.

Prototipo: https://claude.ai/artifact/DLmfsMeerBAkDd8k1wSmT9

Nota de implementación: en la Fase 1 se usa un único usuario local creado automáticamente. El inicio de sesión de Supabase se añade antes de publicar la app.

---

## 1. Análisis de requisitos

### 1.1 Qué es el núcleo
El requisito que más condiciona todo es el **calendario con tres tipos de actividad** (recurrente, puntual, planificable) y **excepciones por fecha**. Objetivos, estudios, entrenamientos, la planificación automática y el asistente leen y escriben sobre ese mismo modelo. Si el modelo de calendario es sólido, el resto se apoya en él; si no, todo falla. Por eso es lo primero que se diseña y lo primero que se prueba.

### 1.2 Entidades principales
| Entidad | Para qué |
|---|---|
| Usuario, Preferencias | Horario visible (07:00–01:00), intervalo, colores, disponibilidad, ajustes de IA |
| Categoría | Colegio, Estudio, Entreno, Tarea, Examen, Viaje, Cita, Personal (color configurable) |
| Serie recurrente | Regla de repetición (días, hora, desde/hasta). Ej.: el horario escolar |
| Excepción de serie | Cambio o cancelación **de una fecha concreta** de una serie (festivo, clase movida) |
| Actividad | Evento puntual o planificable (con fecha/hora o pendiente de colocar) |
| Tarea | Cosa por hacer, con prioridad y fecha límite; puede tener una actividad asociada |
| Objetivo | Diario/semanal/mensual/anual, cuantificable o no, con objetivo padre |
| Asignatura, Tema, Examen, Material | Estudios; el material guarda su texto extraído para la IA |
| Deporte, Rutina, Sesión, Registro | Entrenamientos, con métricas propias por deporte |
| Conversación, Acción de IA | Historial del asistente y registro auditable de cada cambio que propone o hace |

### 1.3 Reglas que hay que garantizar
- Nada se sobrescribe ni desaparece en silencio: los solapes se guardan **marcados como conflicto** y se avisa.
- Cancelar o cambiar una fecha de una serie crea una **excepción**; cambiar "de aquí en adelante" **parte la serie** en dos (lo pasado no cambia).
- Completar algo en un sitio lo actualiza en todos (una sola fuente de verdad en la base de datos).
- El progreso de los objetivos se **calcula** a partir de datos reales (sesiones, horas, tareas), no se escribe a mano salvo en objetivos no cuantificables.
- Toda acción de la IA pasa por funciones validadas; las importantes requieren confirmación y se pueden deshacer.

### 1.4 Ambigüedades detectadas (ver preguntas al final)
Usuario único o varios, dónde se aloja, qué proveedor de IA, idioma (asumo solo español), inicio de semana (asumo lunes), notificaciones (asumo notificaciones web en una fase posterior).

---

## 2. Entorno disponible y limitaciones

**Disponible en este entorno:** Node 22, pnpm, Python 3.13, PostgreSQL 16, Docker, Git, Chromium + Playwright (pruebas de interfaz).

**Limitaciones importantes y solución propuesta:**
1. **El contenedor es temporal.** Lo que no se suba a un repositorio se pierde. → Necesito un repositorio de GitHub donde guardar el código (el acceso a GitHub de esta sesión no está configurado ahora mismo).
2. **No puedes abrir un servidor local de este contenedor.** → Hasta que haya despliegue, te enseño el trabajo con prototipos y capturas; para usarla a diario hay que desplegarla (ver 3.6).
3. **Las funciones de IA necesitan una clave de API**, de pago por uso. → Se guarda en el servidor, nunca en el navegador. Hasta tenerla, el asistente funciona en modo simulado para probar la interfaz.

---

## 3. Arquitectura propuesta

### 3.1 Tecnologías
| Capa | Elección | Por qué |
|---|---|---|
| Aplicación | **Next.js (React) + TypeScript** | Interfaz y servidor en un solo proyecto; el servidor guarda la clave de IA y ejecuta las funciones controladas. TypeScript evita errores en un modelo de datos tan conectado |
| Interfaz | **Tailwind CSS + componentes Radix/shadcn** | Accesibles (teclado, lector de pantalla), coherentes y fáciles de personalizar |
| Calendario | **Componente propio** (+ `dnd-kit` para arrastrar) | Las librerías de calendario no modelan bien series + excepciones + planificables + conflictos; un componente propio da control total sobre lo más importante de la app |
| Recurrencias | **`rrule` (estándar iCalendar)** + tabla de excepciones | Estándar probado; permite exportar/importar con Google Calendar en el futuro |
| Base de datos | **PostgreSQL** con **Drizzle ORM** y migraciones | Relacional (objetivos ↔ actividades ↔ asignaturas), transacciones para cambios de varias actividades a la vez |
| Validación | **Zod** | Mismas reglas para formularios, API y herramientas de la IA |
| Datos en la interfaz | **TanStack Query** | Caché, estados de carga y actualización automática al completar algo |
| IA | **API de Claude (Anthropic)** con *tool use* | Las herramientas (crear actividad, cancelar fecha, proponer plan…) son funciones del servidor con permisos y validación |
| Archivos | Almacenamiento de objetos (Supabase Storage) | PDFs, imágenes de apuntes; se guarda también el texto extraído |
| Pruebas | **Vitest** (lógica) + **Playwright** (interfaz, escritorio y móvil) | Las reglas de recurrencias/conflictos se prueban automáticamente |
| Móvil | Web responsive + **PWA** (instalable) | Una sola aplicación para ordenador y móvil |

### 3.2 Capas (para poder crecer sin rehacer)
```
Interfaz (pantallas, componentes)          ← solo muestra y llama a acciones
        │
Acciones del servidor / API                ← validación (Zod), permisos
        │
Servicios de dominio                       ← reglas: calendario, objetivos, estudios, entrenos, planificador
        │
Repositorios (Drizzle)  →  PostgreSQL
        ▲
Herramientas de la IA  ───┘   (usan los MISMOS servicios, nunca SQL directo)
```
La IA no toca la base de datos: llama a las mismas funciones que la interfaz, así una regla (por ejemplo, "no borrar sin confirmación") se cumple igual venga de donde venga.

### 3.3 Motor de calendario
- Las series se guardan como regla; las ocurrencias de una semana se **calculan** al pedirla (no se generan miles de filas).
- Cada ocurrencia tiene una clave estable `serie@fecha-original`, que permite excepciones (cancelar, mover, cambiar duración) sin tocar la serie.
- "Este y los siguientes" cierra la serie el día anterior y crea una nueva desde esa fecha.
- La detección de conflictos es una función pura con pruebas automáticas.

### 3.4 Planificador semanal
Algoritmo **determinista** (no la IA) que coloca bloques en huecos libres respetando horario fijo, duración, descansos, fechas de examen, disponibilidad y prioridades. Si no cabe todo, devuelve qué falta y por qué. La IA se usa para **entender** lo que pides y **explicar** la propuesta, no para calcular horarios: así el resultado es fiable y repetible. La propuesta se ve en el calendario (borde discontinuo), se puede mover y solo se guarda al aceptarla.

### 3.5 Asistente de IA
- Herramientas tipadas: `consultar_calendario`, `crear_actividad`, `modificar_actividad`, `cancelar_ocurrencia`, `modificar_serie`, `proponer_planificacion`, `actualizar_tarea`, `actualizar_objetivo`, etc.
- Cada herramienta devuelve un **plan de cambios**; el servidor decide si se aplica directo (cambio simple, sin conflictos) o requiere confirmación (conflictos, varias actividades, serie recurrente, intención dudosa).
- Todo cambio queda registrado y se puede **deshacer**.
- Estudios: el chat responde con el material del usuario y **cita** de dónde sale; si no está en los apuntes, lo dice.
- Voz: dictado del navegador (Web Speech API), sin coste.

### 3.6 Despliegue y datos (recomendación)
| Opción | Ventajas | Inconvenientes |
|---|---|---|
| **A. Supabase + Vercel (recomendada)** | PostgreSQL, inicio de sesión y archivos gestionados; plan gratuito suficiente; accesible desde móvil y ordenador | Requiere crear dos cuentas gratuitas |
| B. Servidor propio con Docker | Control total, datos en tu máquina | Hay que mantener el servidor; acceso desde el móvil más complicado |
| C. Solo local en el navegador | Sin cuentas | Sin sincronización entre dispositivos, riesgo de perder datos, IA no segura sin servidor |

Autenticación: **inicio de sesión de Supabase** (correo + enlace mágico o Google). Aunque solo la uses tú, hace falta porque la app estará en internet.

---

## 4. Plan de fases (sin cambios respecto a lo pedido)
1. **Estructura y diseño** ← estamos aquí: prototipo aprobado → esqueleto del proyecto con navegación, diseño, base de datos y pruebas en marcha.
2. Calendario y planificación (motor de series, excepciones, conflictos, arrastrar, planificador).
3. Objetivos.
4. Estudios.
5. Entrenamientos.
6. Asistente de IA.
7. Pruebas y mejoras.

## 5. Criterio de "la estructura inicial funciona" (para cerrar la Fase 1)
- El proyecto arranca, compila sin errores y pasa lint y tipos.
- Navegación por los 8 apartados, en escritorio y móvil (pruebas de Playwright con capturas).
- Base de datos con migraciones aplicadas; un dato creado sobrevive a recargar la página.
- Datos de demostración que se cargan y se borran con un botón.
- Código subido al repositorio.
