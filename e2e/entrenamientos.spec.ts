import { expect, test, type Page } from "@playwright/test";
import { toast } from "./helpers";

const tabs = (page: Page) => page.getByRole("navigation", { name: "Secciones de entrenamientos" });

test("gimnasio: deporte, rutina, registrar series, récord y progreso", async ({ page }, info) => {
  const name = `Gimnasio ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/entrenamientos?tab=deportes");
  await page.getByRole("button", { name: "Añadir deporte" }).first().click();
  const form = page.getByRole("form", { name: "Nuevo deporte" });
  await form.getByLabel("Deporte", { exact: true }).fill(name);
  await expect(form.getByLabel("Tipo")).toHaveValue("gimnasio"); // se deduce del nombre
  await form.getByLabel("Nivel").selectOption("intermedio");
  await form.getByLabel("Días por semana").fill("3");
  await form.getByLabel("Limitaciones o lesiones").fill("Molestias en el hombro derecho");
  await form.getByRole("button", { name: "Añadir deporte" }).click();
  await expect(toast(page)).toContainText(`Añadido el deporte «${name}»`);
  await expect(page.getByRole("article", { name })).toContainText("Molestias en el hombro derecho");

  // Ejercicio propio en la biblioteca (así los récords no dependen de otras pruebas)
  await tabs(page).getByRole("link", { name: "Rutinas" }).click();
  const press = `Press prueba ${info.project.name} ${Date.now() % 100000}`;
  await page.getByRole("button", { name: "Ver y añadir" }).click();
  const lib = page.getByRole("form", { name: "Nuevo ejercicio" });
  await lib.getByLabel("Nombre del ejercicio").fill(press);
  await lib.getByLabel("Grupo muscular").selectOption("Pecho");
  await lib.getByRole("button", { name: "Añadir" }).click();
  await expect(toast(page)).toContainText(`Añadido el ejercicio «${press}»`);

  // Rutina con dos ejercicios
  const section = page.getByRole("region", { name: `Rutinas de ${name}` });
  await section.getByRole("button", { name: "Nueva rutina" }).click();
  const editor = section.getByRole("form", { name: "Nueva rutina" });
  await editor.getByLabel("Nombre de la rutina").fill("Empuje");
  for (const ex of [press, "Fondos en paralelas"]) {
    await editor.getByLabel("Ejercicio para la rutina").selectOption({ label: ex });
    await editor.getByRole("button", { name: "Añadir a la rutina" }).click();
  }
  await editor.getByRole("group", { name: press }).getByLabel("Peso (kg)").fill("40");
  await editor.getByRole("button", { name: "Crear rutina" }).click();
  await expect(toast(page)).toContainText("Creada la rutina «Empuje» (2 ejercicios)");

  // Empezar la rutina: las series vienen rellenas
  await section.getByTestId("routine").filter({ hasText: "Empuje" }).getByRole("link", { name: "Empezar" }).click();
  const log = page.getByRole("form", { name: "Registrar entrenamiento" });
  await expect(log.getByRole("group", { name: press }).getByLabel(`Peso serie 1 de ${press}`)).toHaveValue("40");
  await log.getByRole("group", { name: "Fondos en paralelas" }).getByRole("button", { name: "Descanso 1:30" }).click();
  await expect(page.getByRole("timer")).toContainText("Descanso Fondos en paralelas");
  await log.getByLabel("Esfuerzo (1 = muy suave, 10 = máximo)").selectOption("8");
  await log.getByRole("button", { name: "Guardar entrenamiento" }).click();
  await expect(toast(page)).toContainText("Entrenamiento registrado.");
  await expect(page).toHaveURL(/tab=historial/);
  await toast(page).getByRole("button", { name: "Cerrar aviso" }).click();
  await expect(page.getByTestId("session-card").first()).toContainText(`${name}: Empuje`);
  await expect(page.getByTestId("session-card").first()).toContainText(`${press}:`);

  // Repetir con más peso → récord
  await page.getByTestId("session-card").first().getByRole("link", { name: "Repetir" }).click();
  for (let i = 1; i <= 3; i++) await page.getByLabel(`Peso serie ${i} de ${press}`).fill("42,5");
  await page.getByRole("button", { name: "Guardar entrenamiento" }).click();
  await expect(toast(page)).toContainText(`¡Récord! ${press}: más peso: 42,5 kg`);

  // Progreso: marca y objetivo
  await tabs(page).getByRole("link", { name: "Progreso" }).click();
  await expect(page.getByRole("region", { name: "Tus marcas" })).toContainText(press);
  await page.getByRole("combobox", { name: /^Ejercicio/ }).selectOption({ label: press });
  const target = page.getByRole("form", { name: `Marca objetivo de ${press}` });
  await target.getByLabel("Peso (kg)").fill("50");
  await target.getByRole("button", { name: "Guardar objetivo" }).click();
  await expect(toast(page)).toContainText(`Guardada la marca objetivo de «${press}»`);
  await expect(target).toContainText("Llevas el 85 %");
});

test("otro deporte con métricas propias: ritmo, historial y borrar con deshacer", async ({ page }, info) => {
  const name = `Correr ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/entrenamientos?tab=deportes");
  await page.getByRole("button", { name: "Añadir deporte" }).first().click();
  const form = page.getByRole("form", { name: "Nuevo deporte" });
  await form.getByLabel("Deporte", { exact: true }).fill(name);
  await expect(form.getByText("Distancia (km)")).toBeVisible(); // métricas propuestas para correr
  await form.getByRole("button", { name: "Añadir deporte" }).click();
  await expect(toast(page)).toContainText("Añadido el deporte");

  await page.goto("/entrenamientos?tab=registrar");
  const log = page.getByRole("form", { name: "Registrar entrenamiento" });
  await log.getByRole("combobox", { name: /^Deporte/ }).selectOption({ label: name });
  await log.getByLabel("Duración (minutos)").fill("27");
  await log.getByLabel("Distancia (km)").fill("5");
  await expect(page.getByTestId("pace")).toHaveText("5:24 min/km");
  await log.getByRole("button", { name: "Guardar entrenamiento" }).click();
  await expect(toast(page)).toContainText("Entrenamiento registrado.");
  const card = page.getByTestId("session-card").filter({ hasText: name });
  await expect(card).toContainText("Distancia: 5 km");
  await expect(card).toContainText("ritmo 5:24 min/km");

  await card.getByRole("button", { name: "Eliminar" }).click();
  await card.getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(toast(page)).toContainText("Eliminado el entrenamiento");
  await expect(page.getByTestId("session-card").filter({ hasText: name })).toHaveCount(0);
  await toast(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByTestId("session-card").filter({ hasText: name })).toHaveCount(1);
});

test("demo: registrar un entreno del calendario y plan semanal con IA", async ({ page }) => {
  await page.goto("/configuracion");
  await page.getByRole("button", { name: /Cargar datos de demostración|Volver a cargar/ }).click();
  await expect(page.getByText("Datos de demostración cargados.")).toBeVisible();

  await page.goto("/entrenamientos");
  const planned = page.getByRole("region", { name: "Previstos en el calendario" });
  await expect(planned).toContainText("Gimnasio · Torso A");
  await planned.getByRole("link", { name: "Registrar" }).first().click();
  const log = page.getByRole("form", { name: "Registrar entrenamiento" });
  await expect(page.getByText("Del calendario: Gimnasio · Torso A")).toBeVisible();
  await expect(log.getByRole("group", { name: "Press banca" })).toBeVisible();
  await expect(log.getByRole("group", { name: "Press banca" }).getByText(/Última vez/)).toBeVisible();
  await log.getByRole("button", { name: "Guardar entrenamiento" }).click();
  await expect(toast(page)).toContainText("Entrenamiento registrado.");
  await tabs(page).getByRole("link", { name: "Resumen" }).click();
  await expect(page.getByRole("region", { name: "Previstos en el calendario" }).getByText("Registrado").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Entrenamientos de esta semana" })).toContainText("Gimnasio: Torso A");

  // Plan semanal con la IA (falsa): se revisa y se añade al calendario
  await tabs(page).getByRole("link", { name: "Plan con IA" }).click();
  await expect(page.getByRole("note")).toContainText("no sustituye a un entrenador");
  await page.getByRole("button", { name: "Proponer plan" }).click();
  await expect(page.getByTestId("plan-view")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("plan-day").first()).toContainText("18:00");
  await page.getByRole("button", { name: "Añadir solo esa semana" }).click();
  await expect(toast(page)).toContainText("Plan de entrenamiento añadido al calendario");
  await toast(page).getByRole("button", { name: "Cerrar aviso" }).click();

  // Rutinas con IA: se guardan como rutinas (crea el ejercicio que no existía)
  await page.getByRole("form", { name: "Rutinas con IA" }).getByRole("combobox", { name: /^Deporte/ }).selectOption({ label: "Gimnasio" });
  await page.getByRole("button", { name: "Proponer rutinas" }).click();
  await expect(page.getByTestId("plan-routine").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Guardar como mis rutinas" }).click();
  await expect(toast(page)).toContainText("Guardadas 3 rutinas de «Gimnasio» propuestas por la IA");
  await page.goto("/entrenamientos?tab=rutinas");
  await expect(page.getByTestId("routine").filter({ hasText: "Rutina de prueba 1" })).toContainText("Ejercicio inventado de prueba");
});
