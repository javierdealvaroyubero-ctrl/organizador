import { expect, test, type Page } from "@playwright/test";
import { addDays, mondayOf, todayISO } from "./helpers";

// La IA de las pruebas es falsa: reconoce frases sencillas y llama a las herramientas reales de la app.
const chat = (page: Page) => page.getByRole("log", { name: "Conversación con el asistente" });
async function say(page: Page, text: string) {
  await page.getByLabel("Mensaje para el asistente").fill(text);
  await page.getByRole("button", { name: "Enviar" }).click();
}

test("desde cualquier pantalla: crea una tarea al momento y se puede deshacer", async ({ page }, info) => {
  const title = `comprar leche ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir asistente" }).click();
  const drawer = page.getByRole("complementary", { name: "Asistente de IA" });
  await drawer.getByRole("button", { name: "Nueva conversación" }).click();
  await say(page, `Apunta una tarea: ${title}`);
  const card = chat(page).getByTestId("evento-asistente").filter({ hasText: title });
  await expect(card).toContainText(`Tarea «${title}» añadida`);
  await expect(chat(page).getByText("Listo (respuesta de prueba).")).toBeVisible();
  await drawer.getByRole("button", { name: "Cerrar asistente" }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();

  // Al volver a abrirlo sigue la misma conversación, y el cambio se deshace con un botón.
  await page.getByRole("button", { name: "Abrir asistente" }).click();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Deshacer" }).click();
  await expect(card.getByText("Deshecho")).toBeVisible();
  await drawer.getByRole("button", { name: "Cerrar asistente" }).click();
  await expect(page.getByText(title, { exact: true })).toBeHidden();
});

test("borrar pide confirmación: cancelar no cambia nada y confirmar lo hace", async ({ page }, info) => {
  const title = `tarea a borrar ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/asistente");
  await page.getByRole("button", { name: "¿Qué tengo hoy?", exact: true }).click();
  await expect(chat(page).getByText("Listo (respuesta de prueba).")).toBeVisible();
  await expect(page).toHaveURL(/\/asistente\?c=/);
  await expect(chat(page).getByTestId("evento-asistente")).toHaveCount(0); // consultar no cambia nada

  await say(page, `Apunta una tarea: ${title}`);
  await expect(chat(page).getByTestId("evento-asistente").filter({ hasText: "añadida" })).toBeVisible();

  await say(page, `Borra la tarea: ${title}`);
  const proposal = chat(page).getByRole("group", { name: "Propuesta pendiente de confirmar" });
  await expect(proposal).toContainText(`Eliminar la tarea «${title}»`);
  await proposal.getByRole("button", { name: "Cancelar" }).click();
  const resolved = chat(page).getByRole("group", { name: "Propuesta" }).filter({ hasText: `Eliminar la tarea «${title}»` });
  await expect(resolved.first()).toContainText("Cancelado");
  await page.goto("/");
  await expect(page.getByText(title, { exact: true })).toBeVisible();

  await page.goBack();
  await say(page, `Borra la tarea: ${title}`);
  const second = chat(page).getByRole("group", { name: "Propuesta pendiente de confirmar" });
  await second.getByRole("button", { name: "Confirmar" }).click();
  await expect(chat(page).getByText(`Tarea «${title}» eliminada`)).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(title, { exact: true })).toBeHidden();

  // La conversación queda guardada en la lista.
  await page.goto("/asistente");
  await expect(page.getByRole("complementary", { name: "Conversaciones" }).getByRole("link", { name: "¿Qué tengo hoy?", exact: true }).first()).toBeVisible();
});

test("marcar festivo: dice qué hará y solo lo hace al confirmar", async ({ page }, info) => {
  const date = addDays(mondayOf(todayISO()), 7 * (info.project.name === "movil" ? 61 : 60));
  const name = `fiesta del pueblo ${info.project.name}`;
  await page.goto("/asistente");
  await say(page, `El ${date} es festivo: ${name}`);
  const proposal = chat(page).getByRole("group", { name: "Propuesta pendiente de confirmar" });
  await expect(proposal).toContainText(`como festivo («${name}»)`);
  await expect(page).toHaveURL(/\/asistente\?c=/);
  await page.goto(`/calendario?vista=dia&fecha=${date}`);
  await expect(page.getByTestId("time-grid")).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
  await page.goBack();
  await chat(page).getByRole("group", { name: "Propuesta pendiente de confirmar" }).getByRole("button", { name: "Confirmar" }).click();
  await expect(chat(page).getByRole("group", { name: "Propuesta" })).toContainText("Confirmado");
  await page.goto(`/calendario?vista=dia&fecha=${date}`);
  await expect(page.getByText(name).first()).toBeVisible();

  // Se puede deshacer desde el chat (y así no queda un festivo que afecte a otras pruebas).
  await page.goBack();
  const done = chat(page).getByRole("group", { name: "Propuesta" }).filter({ hasText: name });
  await done.getByRole("button", { name: "Deshacer" }).click();
  await expect(done.getByText("Deshecho")).toBeVisible();
});
