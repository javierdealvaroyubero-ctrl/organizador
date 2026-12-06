import { expect, type Page, type TestInfo } from "@playwright/test";

export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1000) < 768;

/** Fecha de hoy en Madrid (AAAA-MM-DD). */
export const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const mondayOf = (iso: string) => addDays(iso, -((new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7));

/**
 * Semana futura propia de cada proyecto (escritorio, móvil), para que las pruebas no se pisen entre sí
 * y el planificador tenga días por delante.
 */
export const testWeek = (info: TestInfo) => addDays(mondayOf(todayISO()), info.project.name === "movil" ? 21 : 14);

export const week = (monday: string) => `/calendario?vista=semana&fecha=${monday}`;
export const day = (date: string) => `/calendario?vista=dia&fecha=${date}`;

/** Pulsa el hueco de un día a una hora (usa las etiquetas de hora de la rejilla). */
export async function clickSlot(page: Page, date: string, hhmm: string) {
  const label = page.getByTestId("time-grid").getByText(hhmm, { exact: true }).first();
  await label.scrollIntoViewIfNeeded();
  const lb = (await label.boundingBox())!;
  const col = (await page.getByTestId(`day-${date}`).boundingBox())!;
  await page.mouse.click(col.x + col.width / 2, lb.y + lb.height / 2 + 6);
}

export async function loadDemo(page: Page) {
  await page.goto("/configuracion");
  await page.getByRole("button", { name: /Cargar datos de demostración|Volver a cargar/ }).click();
  await expect(page.getByText("Datos de demostración cargados.")).toBeVisible();
}

export const toast = (page: Page) => page.getByTestId("toast");
