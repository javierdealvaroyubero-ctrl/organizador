import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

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

/**
 * Gestos con el dedo (pantalla táctil real de Chromium, por CDP).
 * `hold`: ms con el dedo quieto antes de moverlo (0 = deslizar sin mantener).
 */
export async function touchGesture(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, { hold = 0, steps = 12, upAfter = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x: number, y: number) => [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(from.x, from.y) });
  if (hold) await page.waitForTimeout(hold);
  const moves = from.x === to.x && from.y === to.y ? 0 : steps;
  for (let i = 1; i <= moves; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(from.x + ((to.x - from.x) * i) / moves, from.y + ((to.y - from.y) * i) / moves) });
    await page.waitForTimeout(16);
  }
  if (upAfter) await page.waitForTimeout(upAfter);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** Espera a que un elemento deje de desplazarse (la inercia de un deslizamiento). */
export async function scrollSettled(el: Locator) {
  let prev = "";
  await expect.poll(async () => {
    const now = await el.evaluate((e) => `${e.scrollLeft},${e.scrollTop}`);
    const still = now === prev;
    prev = now;
    return still;
  }, { intervals: [200] }).toBe(true);
}
