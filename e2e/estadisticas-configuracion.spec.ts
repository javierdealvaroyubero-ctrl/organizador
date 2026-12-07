import { expect, test } from "@playwright/test";

const kpi = (page: import("@playwright/test").Page, label: string) => page.getByTestId(`kpi-${label}`);

test("estadísticas con datos reales: completar una tarea se refleja al momento", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/estadisticas");
  await expect(page.getByRole("heading", { level: 1, name: "Estadísticas" })).toBeVisible();
  for (const h of ["Esta semana", "Objetivos en curso", "Horas de estudio por semana", "Minutos de entrenamiento por semana", "Tareas completadas por semana", "Constancia"]) {
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  }
  const before = Number(await kpi(page, "Tareas completadas").textContent());

  const title = `Tarea para estadísticas ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/");
  await page.getByLabel("Nueva tarea").fill(title);
  await page.getByLabel("Nueva tarea").press("Enter");
  await expect(page.getByText("Tarea añadida.")).toBeVisible();
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/"));
  await page.getByRole("checkbox", { name: `Completar «${title}»` }).click();
  await saved;

  await page.goto("/estadisticas");
  await expect(kpi(page, "Tareas completadas")).toHaveText(String(before + 1));
  expect(errors).toEqual([]);
});

test("configuración de la IA: comprobar que responde y elegir el modelo", async ({ page }) => {
  await page.goto("/configuracion");
  const ai = page.locator("section").filter({ has: page.getByRole("heading", { name: "Inteligencia artificial" }) });
  await ai.getByRole("button", { name: "Comprobar la IA" }).click();
  await expect(ai.getByRole("status")).toContainText("La IA funciona");

  const model = ai.getByRole("combobox", { name: /^Modelo de IA/ });
  await model.selectOption("claude-sonnet-5-5");
  await expect(ai.getByRole("status")).toHaveText("Modelo guardado.");
  await page.reload();
  await expect(model).toHaveValue("claude-sonnet-5-5");
  await model.selectOption("claude-opus-5-5");
  await expect(ai.getByRole("status")).toHaveText("Modelo guardado.");
});

test("copia de seguridad: descarga todos los datos en un archivo", async ({ page, request }) => {
  await page.goto("/configuracion");
  await expect(page.getByRole("link", { name: "Descargar copia de mis datos" })).toHaveAttribute("href", "/api/exportar");
  const res = await request.get("/api/exportar");
  expect(res.ok()).toBe(true);
  expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="organizador-copia-\d{4}-\d{2}-\d{2}\.json"/);
  const data = await res.json();
  expect(data.app).toBe("Organizador");
  expect(Array.isArray(data.tareas)).toBe(true);
  expect(data.calendario).toHaveProperty("series");
  expect(data.entrenamientos).toHaveProperty("sesiones");
});
