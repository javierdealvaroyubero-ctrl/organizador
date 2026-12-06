import { expect, test } from "@playwright/test";
import { addDays, loadDemo, mondayOf, toast, todayISO } from "./helpers";

test("objetivos conectados: el progreso del mensual sube al cumplir sus objetivos semanales, y borrar se puede deshacer", async ({ page }, info) => {
  const month = info.project.name === "movil" ? "2027-07-01" : "2027-06-01";
  const title = `Mes de prueba ${info.project.name}`;
  await page.goto(`/objetivos?vista=mensual&fecha=${month}`);
  await page.getByRole("button", { name: "Nuevo objetivo" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Objetivo").fill(title);
  await dialog.getByRole("button", { name: "Crear objetivo" }).click();
  await expect(toast(page)).toContainText(`Creado el objetivo «${title}»`);

  await page.getByRole("button", { name: new RegExp(title) }).click();
  const panel = page.getByRole("complementary", { name: "Detalles del objetivo" });
  await expect(panel.getByTestId("goal-pct")).toHaveText("0 %");
  for (const t of ["Primera semana", "Segunda semana"]) {
    await panel.getByRole("button", { name: "Añadir objetivo más pequeño" }).click();
    await expect(page.getByRole("dialog").getByLabel("Tipo")).toHaveValue("semanal");
    await page.getByRole("dialog").getByLabel("Objetivo").fill(t);
    await page.getByRole("dialog").getByRole("button", { name: "Crear objetivo" }).click();
    await expect(panel.getByText(t)).toBeVisible();
  }
  await panel.getByRole("checkbox", { name: "Marcar «Primera semana» como cumplido" }).click();
  await expect(panel.getByTestId("goal-pct")).toHaveText("50 %");

  // Tarea concreta del objetivo
  await panel.getByLabel("Nueva tarea del objetivo").fill("Hacer el plan del mes");
  await panel.getByLabel("Nueva tarea del objetivo").press("Enter");
  await expect(panel.getByText("Hacer el plan del mes")).toBeVisible();

  // Borrar pide confirmación; los objetivos más pequeños se conservan; se puede deshacer
  await panel.getByRole("button", { name: "Eliminar" }).last().click();
  await panel.getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(toast(page)).toContainText("siguen como independientes");
  await expect(page.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
  await toast(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(panel.getByTestId("goal-pct")).toHaveText("50 %");
});

test("objetivo medible de horas: se calcula con el calendario y se puede repartir en bloques", async ({ page }, info) => {
  const week = addDays(mondayOf(todayISO()), info.project.name === "movil" ? 63 : 56); // semanas futuras propias
  const title = `Estudiar 2 horas ${info.project.name}`;
  await page.goto(`/objetivos?vista=semanal&fecha=${week}`);
  await page.getByRole("button", { name: "Nuevo objetivo" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Objetivo").fill(title);
  await dialog.getByLabel("Se puede medir").check();
  await dialog.getByLabel("Cómo se mide").selectOption("horas");
  await dialog.getByLabel("Meta").fill("2");
  await dialog.getByRole("button", { name: "Crear objetivo" }).click();
  await expect(toast(page)).toContainText("Creado el objetivo");
  await page.getByRole("button", { name: new RegExp(title) }).click();
  const panel = page.getByRole("complementary", { name: "Detalles del objetivo" });
  await expect(panel.getByText("0 de 2 h")).toBeVisible();
  await panel.getByRole("button", { name: "Repartir en el calendario" }).click();
  await expect(toast(page)).toContainText("Creados 2 bloques");
  await expect(panel.getByText("Por planificar · 60 min")).toHaveCount(2);
});

test("revisión semanal: estadísticas y notas que se guardan", async ({ page }, info) => {
  const week = addDays(mondayOf(todayISO()), info.project.name === "movil" ? -14 : -7);
  await page.goto(`/objetivos/revision?semana=${week}`);
  await expect(page.getByRole("heading", { name: "Revisión semanal" })).toBeVisible();
  await expect(page.getByText("objetivos cumplidos")).toBeVisible();
  const notes = `Nota de ${info.project.name}`;
  await page.getByLabel("Notas de la revisión").fill(notes);
  await page.getByRole("button", { name: "Guardar notas" }).click();
  await expect(toast(page)).toContainText("Revisión guardada.");
  await page.reload();
  await expect(page.getByLabel("Notas de la revisión")).toHaveValue(notes);
});

test("Inicio y el día del calendario muestran los objetivos con su progreso", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/");
  const week = page.getByRole("region", { name: "Objetivos de la semana" });
  await expect(week.getByText("Estudiar 10 horas")).toBeVisible();
  await expect(week.getByText("Preparar el examen de Historia")).toBeVisible();
  await expect(week.getByText("1 de 3 tareas")).toBeVisible();
  await expect(page.getByRole("region", { name: "Objetivos de hoy" }).getByText("Repasar 1 hora de Matemáticas")).toBeVisible();

  await page.goto(`/calendario?vista=dia&fecha=${todayISO()}`);
  const day = page.getByRole("region", { name: "Objetivos del día" });
  await expect(day.getByText("Repasar 1 hora de Matemáticas")).toBeVisible();
  await day.getByRole("button", { name: /Repasar 1 hora de Matemáticas/ }).click();
  await expect(page).toHaveURL(/\/objetivos\?vista=diario/);
  await expect(page.getByRole("complementary", { name: "Detalles del objetivo" })).toContainText("Repasar 1 hora de Matemáticas");
});

test("una tarea se puede pasar a mañana y eliminar con confirmación", async ({ page }, info) => {
  const title = `Reprogramar ${info.project.name} ${Date.now()}`;
  await page.goto("/");
  await page.getByLabel("Nueva tarea").fill(title);
  await page.getByLabel("Nueva tarea").press("Enter");
  const tasks = page.getByRole("region", { name: "Tareas y prioridades" });
  await tasks.getByRole("button", { name: title }).click();
  await tasks.getByRole("button", { name: "Mañana" }).click();
  await expect(toast(page).first()).toContainText("pasada a mañana");
  await expect(tasks.getByRole("button", { name: title })).toHaveCount(0);

  await page.goto(`/calendario?vista=dia&fecha=${addDays(todayISO(), 1)}`);
  const dayTasks = page.getByRole("region", { name: "Tareas" }).first();
  await dayTasks.getByRole("button", { name: title }).click();
  await dayTasks.getByRole("button", { name: "Eliminar" }).click();
  await dayTasks.getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(page.getByText(`Tarea «${title}» eliminada`)).toBeVisible();
});
