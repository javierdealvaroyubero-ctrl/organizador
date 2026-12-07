import { expect, test, type Page } from "@playwright/test";

const SECTIONS = [
  ["/", "Inicio"], ["/calendario", "Calendario"], ["/objetivos", "Objetivos"], ["/estudios", "Estudios"],
  ["/entrenamientos", "Entrenamientos"], ["/asistente", "Asistente"], ["/estadisticas", "Estadísticas"], ["/configuracion", "Configuración"],
] as const;

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1000) < 768;

async function goTo(page: Page, label: string) {
  if (!isMobile(page)) return page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: label }).click();
  const bottom = page.getByRole("navigation", { name: "Navegación", exact: true });
  const direct = bottom.getByRole("link", { name: label });
  if (await direct.count()) return direct.click();
  await bottom.getByRole("button", { name: "Más" }).click();
  await page.getByRole("dialog", { name: "Más apartados" }).getByRole("link", { name: label }).click();
}

test("se puede llegar a los 8 apartados desde la navegación", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  for (const [path, label] of SECTIONS) {
    await goTo(page, label);
    await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/$" : path}`));
    if (path !== "/" && path !== "/calendario") await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("el asistente se abre desde cualquier pantalla", async ({ page }) => {
  await page.goto("/objetivos");
  await page.getByRole("button", { name: "Abrir asistente" }).click();
  await expect(page.getByRole("complementary", { name: "Asistente de IA" })).toBeVisible();
  await page.getByRole("button", { name: "Cerrar asistente" }).click();
  await expect(page.getByRole("complementary", { name: "Asistente de IA" })).toBeHidden();
});

test("una tarea creada sigue ahí al recargar y al completarla", async ({ page }, info) => {
  const title = `Tarea de prueba ${info.project.name} ${Date.now()}`;
  await page.goto("/");
  await page.getByLabel("Nueva tarea").fill(title);
  await page.getByLabel("Nueva tarea").press("Enter");
  await expect(page.getByText("Tarea añadida.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
  // La casilla cambia al instante; se espera a que el servidor confirme el guardado antes de recargar.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/"));
  await page.getByRole("checkbox", { name: `Completar «${title}»` }).click();
  await expect(page.getByRole("checkbox", { name: `Marcar «${title}» como pendiente` })).toBeVisible();
  await saved;
  await page.reload();
  await expect(page.getByRole("checkbox", { name: `Marcar «${title}» como pendiente` })).toBeChecked();
});

test("una tarea vacía muestra un error claro", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Añadir" }).click();
  await expect(page.getByText("Escribe un título para la tarea.")).toBeVisible();
});

test("en local no hay inicio de sesión: /login lleva a Inicio y la comprobación de salud responde", async ({ page, request }) => {
  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);
  const r = await request.get("/api/salud");
  expect(await r.json()).toEqual({ ok: true, inicioDeSesion: false });
});

test("se puede instalar en el móvil: manifiesto e iconos", async ({ page, request }) => {
  const m = await request.get("/manifest.webmanifest");
  expect(m.ok()).toBe(true);
  const manifest = await m.json();
  expect(manifest).toMatchObject({ name: "Organizador", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()["content-type"]).toBe("image/png");
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect((await request.get(apple!)).ok()).toBe(true);
});
