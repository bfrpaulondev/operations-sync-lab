import { expect, test } from "@playwright/test";

test("duplicado, indisponibilidade, recuperação e reinício", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Operações em Escala" }),
  ).toBeVisible();
  // Consulta os valores visíveis, sem recorrer ao estado interno da aplicação.
  const value = (label: string) =>
    page
      .locator(".metric")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator("dd");
  await page.getByRole("button", { name: "Simular pedido duplicado" }).click();
  await expect(value("Pedidos únicos")).toHaveText("1");
  await expect(value("Duplicados evitados")).toHaveText("1");
  await expect(value("Registos no ERP")).toHaveText("1");

  await page.getByRole("button", { name: "Simular falha do ERP" }).click();
  await expect(page.getByText("ERP offline", { exact: true })).toBeVisible();
  await expect(page.getByText("A repetir", { exact: true })).toBeVisible();
  await expect(value("Registos no ERP")).toHaveText("1");

  await page.getByRole("button", { name: "Recuperar ERP" }).click();
  await expect(value("Registos no ERP")).toHaveText("2");
  await expect(page.getByText("ERP online", { exact: true })).toBeVisible();

  await page.reload();
  await expect(value("Entregues")).toHaveText("2");
  await page.getByRole("button", { name: "Reiniciar" }).click();
  await expect(value("Pedidos únicos")).toHaveText("0");
});

test("layout móvel e sessões independentes", async ({ browser, baseURL }) => {
  const first = await browser.newContext({
    baseURL,
    viewport: { width: 375, height: 812 },
  });
  const second = await browser.newContext({ baseURL });
  try {
    const mobile = await first.newPage();
    await mobile.goto("/");
    await mobile.getByRole("button", { name: "Enviar pedido" }).click();
    await expect(mobile.getByText("PED-001")).toBeVisible();
    expect(
      await mobile.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);

    const other = await second.newPage();
    await other.goto("/");
    await expect(other.getByText(/Ainda não há pedidos/)).toBeVisible();
    await expect(other.getByText("PED-001")).toHaveCount(0);
  } finally {
    await first.close();
    await second.close();
  }
});
