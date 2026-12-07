import { expect, test } from "@playwright/test";
import path from "node:path";
import { addDays, toast, todayISO } from "./helpers";

test("asignatura completa: temas, examen con temario, material PDF y herramientas de IA", async ({ page }, info) => {
  const name = `Ciencias ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/estudios");
  await page.getByRole("button", { name: "Nueva asignatura" }).click();
  const form = page.getByRole("form", { name: "Nueva asignatura" });
  await form.getByLabel("Nombre").fill(name);
  await form.getByRole("button", { name: "Crear asignatura" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();

  // Temas
  await page.getByRole("navigation", { name: "Secciones de la asignatura" }).getByRole("link", { name: "Temas" }).click();
  for (const t of ["Tema 1: Células", "Tema 2: Plantas"]) {
    await page.getByLabel("Nuevo tema").fill(t);
    await page.getByRole("button", { name: "Añadir", exact: true }).click();
    await expect(page.getByText(t, { exact: true })).toBeVisible();
  }

  // Examen con temario: aparece en el calendario
  await page.getByRole("navigation", { name: "Secciones de la asignatura" }).getByRole("link", { name: "Exámenes" }).click();
  await page.getByRole("button", { name: "Añadir examen" }).click();
  const exam = page.getByRole("form", { name: "Nuevo examen" });
  const date = addDays(todayISO(), info.project.name === "movil" ? 40 : 30);
  await exam.getByLabel("Fecha").fill(date);
  await exam.getByLabel("Hora (opcional)").fill("09:00");
  await exam.getByRole("group", { name: "Temario del examen" }).getByRole("button", { name: "Tema 2: Plantas" }).click();
  await exam.getByRole("button", { name: "Guardar examen" }).click();
  await expect(toast(page)).toContainText(`Examen «Examen de ${name}» añadido al calendario`);
  await expect(page.getByText("Entra: Tema 2: Plantas")).toBeVisible();
  await toast(page).getByRole("button", { name: "Cerrar aviso" }).click(); // en el móvil el aviso tapa el botón
  await page.getByRole("button", { name: "Planificar el estudio" }).click();
  await page.getByRole("button", { name: "Repartir" }).click();
  await expect(toast(page)).toContainText("bloques de estudio");

  // Material: un PDF real del que se extrae el texto
  await page.getByRole("navigation", { name: "Secciones de la asignatura" }).getByRole("link", { name: "Material" }).click();
  const upload = page.getByRole("form", { name: "Subir material" });
  await upload.getByLabel(/Archivos/).setInputFiles(path.join(__dirname, "fixture-apuntes.pdf"));
  await upload.getByLabel("Tema").selectOption({ label: "Tema 2: Plantas" });
  await upload.getByRole("button", { name: "Subir" }).click();
  await expect(upload.getByRole("status")).toContainText("subido");
  await expect(page.getByTestId("material-row").first()).toContainText("Listo para la IA");

  // Test con la IA (falsa): se responde y se corrige con explicación
  await page.getByRole("navigation", { name: "Secciones de la asignatura" }).getByRole("link", { name: "Estudiar con IA" }).click();
  await page.getByRole("button", { name: /^Test/ }).click();
  await page.getByLabel("Número de preguntas").fill("3");
  await page.getByRole("button", { name: "Generar" }).click();
  await expect(page).toHaveURL(/\/item\//);
  const q1 = page.getByRole("region", { name: "Pregunta 1" });
  await q1.getByText("Opción A").click();
  await q1.getByRole("button", { name: "Comprobar" }).click();
  await expect(q1.getByText("Correcta", { exact: true })).toBeVisible();
  await expect(q1.getByText("Es correcta porque así aparece en tus apuntes")).toBeVisible();
  await page.getByRole("region", { name: "Pregunta 2" }).getByText("Opción B").click();
  await page.getByRole("button", { name: "Terminar y guardar nota" }).click();
  await expect(page.getByTestId("quiz-score")).toHaveText("3,3");
  await expect(page.getByRole("button", { name: "Nuevo examen con lo que he fallado" })).toBeVisible();

  // Resumen
  await page.getByRole("link", { name: "Estudiar con IA" }).click();
  await page.getByRole("button", { name: /^Resumen/ }).click();
  await page.getByRole("button", { name: "Generar" }).click();
  await expect(page.getByText("Respuesta de prueba basada en tu material [F1].")).toBeVisible();
});

test("modo examen: no muestra respuestas hasta entregar; el chat cita los apuntes", async ({ page }) => {
  await page.goto("/configuracion");
  await page.getByRole("button", { name: /Cargar datos de demostración|Volver a cargar/ }).click();
  await expect(page.getByText("Datos de demostración cargados.")).toBeVisible();
  await page.goto("/estudios");
  await page.getByRole("link", { name: /^Historia/ }).first().click();
  await page.getByRole("navigation", { name: "Secciones de la asignatura" }).getByRole("link", { name: "Estudiar con IA" }).click();
  await page.getByRole("button", { name: /^Modo examen/ }).click();
  await page.getByLabel("Número de preguntas").fill("3");
  await page.getByRole("button", { name: "Generar" }).click();
  await expect(page).toHaveURL(/\/item\//);
  await expect(page.getByText("Modo examen: responde a todo")).toBeVisible();
  await expect(page.getByRole("button", { name: "Comprobar" })).toHaveCount(0);
  await expect(page.getByText("Es correcta porque")).toHaveCount(0);
  await page.getByRole("region", { name: "Pregunta 1" }).getByText("Opción A").click();
  await page.getByRole("button", { name: "Entregar examen" }).click();
  await expect(page.getByTestId("quiz-score")).toBeVisible();
  await expect(page.getByText("Es correcta porque").first()).toBeVisible();

  await page.getByRole("link", { name: "Estudiar con IA" }).click();
  await page.getByRole("navigation", { name: "Secciones de la asignatura" }).getByRole("link", { name: "Chat" }).click();
  await page.getByLabel("Tu pregunta").fill("¿Cuándo terminó la Reconquista?");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByTestId("chat-messages")).toContainText("Respuesta de prueba basada en tu material [F1].");
  await page.getByText(/Fragmentos consultados/).click();
  await expect(page.getByTestId("chat-messages")).toContainText("Apuntes: la Reconquista");
});
