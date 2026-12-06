import { expect, test } from "@playwright/test";
import { addDays, clickSlot, day, isMobile, loadDemo, testWeek, toast, todayISO, scrollSettled, touchGesture, week } from "./helpers";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await loadDemo(page);
  await page.close();
});

test("crear pulsando un hueco, arrastrar a otro día, cambiar la duración y deshacer", async ({ page }, info) => {
  test.skip(isMobile(page), "Con ratón; el dedo se prueba en la prueba siguiente");
  const mon = testWeek(info), wed = addDays(mon, 2), thu = addDays(mon, 3);
  const name = `Cita de prueba ${Date.now()}`;
  await page.goto(week(mon));
  await clickSlot(page, wed, "15:00");
  const dialog = page.getByRole("dialog", { name: "Nueva actividad" });
  await dialog.getByLabel("Título").fill(name);
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(toast(page)).toContainText(`Creada «${name}»`);
  const ev = page.getByTestId(`day-${wed}`).getByRole("button", { name: new RegExp(`^${name}, 15:00 a 16:00, Puntual`) });
  await expect(ev).toBeVisible();

  // Arrastrar al jueves, una hora más tarde
  const b = (await ev.boundingBox())!;
  const t = (await page.getByTestId(`day-${thu}`).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 8);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 20, b.y + 20, { steps: 4 });
  await page.mouse.move(t.x + t.width / 2, b.y + 8 + 56, { steps: 10 });
  await page.mouse.up();
  await expect(toast(page)).toContainText(`Movida «${name}»`);
  await page.reload();
  const moved = page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 16:00 a 17:00`) });
  await expect(moved).toBeVisible();

  // Alargar una hora tirando del borde inferior
  const m = (await moved.boundingBox())!;
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.move(m.x + m.width / 2, m.y + m.height - 3);
  await page.mouse.down();
  await page.mouse.move(m.x + m.width / 2, m.y + m.height + 20, { steps: 4 });
  await page.mouse.move(m.x + m.width / 2, m.y + m.height - 3 + 56, { steps: 6 });
  await page.mouse.up();
  await expect(toast(page)).toBeVisible();
  await expect(page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 16:00 a 18:00`) })).toBeVisible();

  // Deshacer devuelve la duración anterior
  await toast(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(toast(page)).toContainText("Deshecho");
  await expect(page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 16:00 a 17:00`) })).toBeVisible();
});

test("con el dedo: tocar abre, deslizar hace scroll, mantener pulsado arrastra y cambia la duración", async ({ page }, info) => {
  test.skip(!isMobile(page), "Gestos táctiles: en el móvil");
  const mon = testWeek(info), wed = addDays(mon, 2), thu = addDays(mon, 3);
  const name = `Dedo ${Date.now()}`;
  await page.goto(week(mon));
  await page.getByRole("button", { name: "Nueva" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva actividad" });
  await dialog.getByLabel("Título").fill(name);
  await dialog.getByLabel("Día", { exact: true }).fill(wed);
  await dialog.getByLabel("Hora", { exact: true }).fill("15:00");
  await dialog.getByRole("button", { name: /^Guardar/ }).click();
  await expect(toast(page)).toContainText(`Creada «${name}»`);
  await toast(page).getByRole("button", { name: "Cerrar aviso" }).click();

  const grid = page.getByTestId("time-grid");
  const ev = page.getByTestId(`day-${wed}`).getByRole("button", { name: new RegExp(`^${name}, 15:00 a 16:00`) });
  // Deja el miércoles a la izquierda y las 15:00 a la vista
  await grid.evaluate((el, d) => {
    const col = document.querySelector(`[data-testid="day-${d}"]`)!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    el.scrollLeft += col.left - r.left - 56;
  }, wed);
  await ev.evaluate((b) => b.scrollIntoView({ block: "center" }));
  const center = async () => { const b = (await ev.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + 12, b }; };

  // Tocar: abre el panel
  let c = await center();
  await touchGesture(page, c, c, { upAfter: 60 });
  await expect(page.getByRole("complementary", { name: "Detalles de la actividad" })).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalles" }).click();

  // Deslizar sin mantener: la rejilla se desplaza y la actividad no se mueve
  c = await center();
  const top0 = await grid.evaluate((el) => el.scrollTop);
  await touchGesture(page, c, { x: c.x, y: c.y - 140 }, { steps: 8 });
  await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(top0 + 40);
  await expect(toast(page)).toHaveCount(0);
  await expect(ev).toBeAttached();
  await scrollSettled(grid);
  await ev.evaluate((b) => b.scrollIntoView({ block: "center" }));

  // Mantener pulsado y arrastrar: al jueves, una hora más tarde
  c = await center();
  const thuCol = (await page.getByTestId(`day-${thu}`).boundingBox())!;
  await touchGesture(page, c, { x: thuCol.x + thuCol.width / 2, y: c.y + 56 }, { hold: 600 });
  await expect(toast(page)).toContainText(`Movida «${name}»`);
  const moved = page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 16:00 a 17:00`) });
  await expect(moved).toBeVisible();
  await toast(page).getByRole("button", { name: "Cerrar aviso" }).click();

  // Mantener pulsada la barrita de abajo: una hora más larga
  const m = (await moved.boundingBox())!;
  const handle = { x: m.x + m.width / 2, y: m.y + m.height - 4 };
  await touchGesture(page, handle, { x: handle.x, y: handle.y + 56 }, { hold: 600 });
  await expect(page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 16:00 a 18:00`) })).toBeVisible();

  // Deshacer
  await toast(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(toast(page)).toContainText("Deshecho");
  await expect(moved).toBeVisible();
});

test("aviso de solape antes de guardar; se guarda sin mover nada y queda marcado", async ({ page }, info) => {
  const mon = testWeek(info), wed = addDays(mon, 2);
  const name = `Solape ${info.project.name}`;
  await page.goto(week(mon));
  // El hueco de las 18:00 ya está ocupado (pulsarlo abriría el gimnasio): se crea con «Nueva»
  await page.getByRole("button", { name: "Nueva" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva actividad" });
  await dialog.getByLabel("Título").fill(name);
  await dialog.getByLabel("Día", { exact: true }).fill(wed);
  await dialog.getByLabel("Hora", { exact: true }).fill("18:00");
  await expect(dialog.getByText(/Se solapa con «Gimnasio · Pierna»/)).toBeVisible();
  await dialog.getByRole("button", { name: "Guardar igualmente" }).click();
  await expect(toast(page)).toContainText("se solapa con «Gimnasio · Pierna»");
  await expect(page.getByRole("button", { name: /^Gimnasio · Pierna, 18:00 a 19:30, Recurrente, con conflicto/ }).first()).toBeAttached();
  await page.getByRole("button", { name: new RegExp(`^${name}, `) }).click();
  await expect(page.getByRole("complementary", { name: "Detalles de la actividad" })).toContainText("Se solapa con Gimnasio · Pierna");
});

test("serie en varios días: cambiar solo un día y luego «este y los siguientes»", async ({ page }, info) => {
  const mon = testWeek(info), tue = addDays(mon, 1), thu = addDays(mon, 3);
  const name = `Natación ${info.project.name}`;
  await page.goto(week(mon));
  await page.getByRole("button", { name: "Nueva" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva actividad" });
  await dialog.getByLabel("Título").fill(name);
  await dialog.getByRole("radio", { name: "Se repite" }).click();
  await dialog.getByRole("button", { name: "Mar" }).click();
  await dialog.getByRole("button", { name: "Jue" }).click();
  await dialog.getByRole("button", { name: "Lun" }).click(); // quitar el lunes que venía marcado
  await dialog.getByLabel("Hora", { exact: true }).fill("07:00");
  await dialog.getByRole("button", { name: /^Guardar/ }).click();
  await expect(toast(page)).toContainText(`Creada «${name}»: martes, jueves a las 07:00`);
  await expect(page.getByRole("button", { name: new RegExp(`^${name}, 07:00 a 08:00, Recurrente`) })).toHaveCount(2);

  // Solo el martes a las 07:30
  await page.getByTestId(`day-${tue}`).getByRole("button", { name: new RegExp(`^${name}`) }).click();
  const panel = page.getByRole("complementary", { name: "Detalles de la actividad" });
  await panel.getByLabel("Hora", { exact: true }).fill("07:30");
  await expect(panel.getByRole("radio", { name: /Solo este día/ })).toBeChecked();
  await panel.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(toast(page)).toContainText(`Cambiada «${name}» solo el martes`);
  await panel.getByRole("button", { name: "Cerrar detalles" }).click();
  await expect(page.getByTestId(`day-${tue}`).getByRole("button", { name: new RegExp(`^${name}, 07:30 a 08:30`) })).toBeAttached();
  await expect(page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 07:00 a 08:00`) })).toBeAttached();

  // Desde el jueves en adelante, 45 minutos
  await page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await panel.getByLabel("Duración").selectOption("45");
  await panel.getByRole("radio", { name: /Este y los siguientes/ }).check();
  await panel.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(toast(page)).toContainText(`desde el jueves`);
  await panel.getByRole("button", { name: "Cerrar detalles" }).click();
  await expect(page.getByTestId(`day-${thu}`).getByRole("button", { name: new RegExp(`^${name}, 07:00 a 07:45`) })).toBeAttached();
  await expect(page.getByTestId(`day-${tue}`).getByRole("button", { name: new RegExp(`^${name}, 07:30 a 08:30`) })).toBeAttached();
  await page.getByRole("link", { name: "Semana siguiente" }).click();
  await expect(page.getByTestId(`day-${addDays(tue, 7)}`).getByRole("button", { name: new RegExp(`^${name}, 07:00 a 07:45`) })).toBeAttached();
});

test("festivo: cancela solo las clases de ese día; quitarlo las recupera", async ({ page }, info) => {
  const mon = testWeek(info);
  await page.goto(day(mon));
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente/ })).toBeVisible();
  await page.getByRole("button", { name: "Marcar como festivo" }).click();
  await page.getByLabel("Nombre del festivo").fill("Fiesta de prueba");
  await page.getByRole("button", { name: "Marcar festivo" }).click();
  await expect(toast(page)).toContainText("Canceladas 5 clases solo ese día");
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente, cancelada/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Gimnasio · Torso A, 18:00 a 19:30, Recurrente$/ })).toBeAttached(); // lo que no es clase sigue

  await page.goto(day(addDays(mon, 7)));
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente$/ })).toBeVisible();

  await page.goto(day(mon));
  await page.getByRole("button", { name: "Fiesta de prueba, todo el día" }).click();
  await page.getByRole("button", { name: "Quitar festivo" }).click();
  await page.getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(toast(page)).toContainText("recuperadas 5 clases");
  await expect(page.getByRole("button", { name: /^Matemáticas, 08:30 a 09:30, Recurrente$/ })).toBeVisible();
});

test("planificar: lo pendiente se propone, se ve en el calendario y al aceptar se guarda", async ({ page }, info) => {
  const mon = testWeek(info);
  const name = `Repasar química ${info.project.name}`;
  await page.goto(week(mon));
  await page.getByRole("button", { name: /^Planificar/ }).click();
  const panel = page.getByRole("complementary", { name: "Planificar la semana" });
  await panel.getByRole("button", { name: "Añadir" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva actividad" });
  await expect(dialog.getByRole("radio", { name: "Por planificar" })).toBeChecked();
  await dialog.getByLabel("Título").fill(name);
  await dialog.getByLabel("Prioridad").selectOption("alta");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(toast(page)).toContainText(`Creada «${name}» en «Por planificar»`);
  await expect(panel.getByRole("listitem").filter({ hasText: name })).toBeVisible();

  await panel.getByRole("button", { name: "Proponer plan" }).click();
  await expect(panel.getByRole("heading", { name: /Propuesta/ })).toBeVisible();
  await expect(panel.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`^Propuesta: ${name}`) })).toBeAttached();
  await panel.getByRole("button", { name: "Aceptar plan" }).click();
  await expect(toast(page)).toContainText("Plan aceptado");
  await expect(page.getByRole("button", { name: new RegExp(`^${name}, .*Planificable`) })).toBeAttached();
  await expect(page.getByRole("button", { name: new RegExp(`^Propuesta: ${name}`) })).toHaveCount(0);
});

test("vistas de día, mes y año", async ({ page }, info) => {
  const mon = testWeek(info);
  await page.goto(week(mon));
  await page.getByRole("navigation", { name: "Vista" }).getByRole("link", { name: "Mes" }).click();
  await expect(page.getByTestId("month-grid")).toBeVisible();
  await page.getByTestId(`month-day-${mon}`).click();
  await expect(page).toHaveURL(new RegExp(`vista=dia&fecha=${mon}`));
  await expect(page.getByTestId("day-summary")).toBeVisible();
  await page.getByRole("navigation", { name: "Vista" }).getByRole("link", { name: "Año" }).click();
  await expect(page.getByRole("region", { name: "enero" })).toBeVisible();
  await expect(page.getByText("Examen", { exact: true })).toBeVisible();
});

test("en Inicio se completan las actividades de hoy y se ve en el calendario", async ({ page }, info) => {
  const today = todayISO();
  const name = `Hoy ${info.project.name} ${Date.now()}`;
  await page.goto(day(today));
  await page.getByRole("button", { name: "Nueva" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva actividad" });
  await dialog.getByLabel("Título").fill(name);
  await dialog.getByLabel("Hora", { exact: true }).fill("23:00");
  await dialog.getByRole("button", { name: /^Guardar/ }).click();
  await expect(toast(page)).toContainText(`Creada «${name}»`);
  await page.goto("/");
  await page.getByRole("checkbox", { name: `Completar «${name}»` }).click();
  await expect(page.getByRole("checkbox", { name: `Marcar «${name}» como pendiente` })).toBeVisible();
  await page.goto(day(today));
  await expect(page.getByRole("button", { name: new RegExp(`^${name}, .*completada`) })).toBeAttached();
});

test("configuración de la planificación: valida y guarda", async ({ page }) => {
  await page.goto("/configuracion");
  await page.getByRole("button", { name: "Añadir franja el domingo" }).click();
  await page.getByRole("button", { name: "Guardar planificación" }).click();
  await expect(page.getByText("Hay franjas que se solapan el mismo día.")).toBeVisible();
  await page.getByRole("button", { name: "Quitar franja del domingo" }).last().click();
  await page.getByLabel("Descanso entre actividades").selectOption("10");
  await page.getByRole("button", { name: "Guardar planificación" }).click();
  await expect(page.getByText("Planificación guardada.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Descanso entre actividades")).toHaveValue("10");
  await page.getByLabel("Descanso entre actividades").selectOption("15");
  await page.getByRole("button", { name: "Guardar planificación" }).click();
  await expect(page.getByText("Planificación guardada.")).toBeVisible();
});
