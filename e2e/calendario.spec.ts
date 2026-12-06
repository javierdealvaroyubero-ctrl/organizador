import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("datos de demostración: se cargan, se ven en el calendario y se borran sin tocar los míos", async ({ page }, info) => {
  const mine = `Mía ${info.project.name} ${Date.now()}`;
  await page.goto("/");
  await page.getByLabel("Nueva tarea").fill(mine);
  await page.getByRole("button", { name: "Añadir" }).click();
  await expect(page.getByText("Tarea añadida.")).toBeVisible();

  await page.goto("/configuracion");
  await page.getByRole("button", { name: /Cargar datos de demostración|Volver a cargar/ }).click();
  await expect(page.getByText("Datos de demostración cargados.")).toBeVisible();

  await page.goto("/calendario");
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente/ }).first()).toBeVisible();
  await expect(page.getByText(/conflicto/).first()).toBeVisible(); // dentista vs fútbol
  await page.getByRole("button", { name: /^Dentista, / }).click();
  await expect(page.getByRole("complementary", { name: "Detalles de la actividad" })).toContainText("Se solapa con Entreno de fútbol");
  await page.getByRole("button", { name: "Cerrar detalles" }).click();
  await expect(page.getByRole("button", { name: /Historia.*cancelada/ })).toBeVisible(); // examen sustituye a la clase

  // la serie aparece también la semana siguiente
  await page.getByRole("link", { name: "Semana siguiente" }).click();
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente/ }).first()).toBeVisible();

  await page.goto("/configuracion");
  await page.getByRole("button", { name: "Eliminar datos de demostración" }).click();
  await page.getByRole("button", { name: "¿Seguro? Pulsa otra vez para borrar" }).click();
  await expect(page.getByText(/Datos de demostración eliminados/)).toBeVisible();

  await page.goto("/calendario");
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente/ })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText(mine)).toBeVisible();
});

test("las preferencias del calendario se guardan", async ({ page }) => {
  await page.goto("/configuracion");
  await page.getByLabel("Intervalo").selectOption("15");
  await expect(page.getByText("Preferencias guardadas.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Intervalo")).toHaveValue("15");
  await page.getByLabel("Intervalo").selectOption("30");
  await expect(page.getByText("Preferencias guardadas.")).toBeVisible();
});
