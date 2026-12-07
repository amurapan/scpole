import type { Page } from "@playwright/test";
export async function navigate(page: Page, label: string) {
  await page
    .locator(".main-nav,.mobile-nav")
    .getByRole("button", { name: label, exact: true })
    .filter({ visible: true })
    .first()
    .click();
}
export async function libraryAction(page: Page, action: string) {
  await navigate(page, "Моя музыка");
  await page.locator(".library-more summary").click();
  await page
    .locator(".library-more")
    .getByRole("button", { name: action, exact: true })
    .click();
}
export async function openDiscover(page: Page) {
  await navigate(page, "Поиск");
  await page.getByRole("button", { name: "Открытия", exact: true }).click();
}
export async function like(page: Page, title: string) {
  await page
    .getByRole("button", { name: `Действия: ${title}`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Добавить в любимые", exact: true })
    .click();
}
