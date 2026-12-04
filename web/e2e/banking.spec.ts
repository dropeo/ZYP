import { expect, test, type Page } from '@playwright/test'

const PASSWORD = 'atlas2026'

// Depois de um arranque a frio, o Keycloak demora a responder ao primeiro pedido.
test.beforeAll(async ({ request }) => {
  await expect
    .poll(async () => (await request.get('/auth/realms/atlas/.well-known/openid-configuration')).status(), {
      timeout: 90_000,
    })
    .toBe(200)
})

async function login(page: Page, username: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(PASSWORD)
  await page.locator('#kc-login').click()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
}

function euros(text: string) {
  return Number(text.replace(/[^\d,-]/g, '').replace(',', '.'))
}

test('relógio ao vivo aparece antes de entrar', async ({ page }) => {
  await page.goto('/')
  const clock = page.locator('.live')
  await expect(clock).toBeVisible()
  await expect(clock.locator('.live-dot')).toBeVisible()
  await expect(clock.locator('.live-time')).toHaveText(/^\d{2}:\d{2}:\d{2}$/)
})

test('cliente transfere para outro cliente e o saldo atualiza', async ({ page }) => {
  await login(page, 'bruno')
  await expect(page.getByText('Olá, Bruno')).toBeVisible()
  const before = euros(await page.getByTestId('total-balance').innerText())

  await page.getByRole('link', { name: 'Nova transferência' }).click()
  await page.getByRole('button', { name: /^Ana Sofia Ribeiro$/ }).click()
  await page.locator('input[name="amount"]').fill('12,34')
  await page.locator('input[name="description"]').fill('Cafés da semana')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('O nome corresponde ao titular da conta.')).toBeVisible()
  await page.getByTestId('confirm-transfer').click()
  await expect(page.getByTestId('transfer-result')).toContainText('Transferência concluída')

  await page.getByRole('link', { name: 'Voltar ao início' }).click()
  await expect
    .poll(async () => euros(await page.getByTestId('total-balance').innerText()))
    .toBeCloseTo(before - 12.34, 2)
})

test('transferência acima do habitual fica retida e o backoffice aprova', async ({ browser }) => {
  const customer = await browser.newPage()
  await login(customer, 'ana')
  await customer.getByRole('link', { name: 'Transferir' }).click()
  await customer.locator('input[name="iban"]').fill('ES9121000418450200051332')
  await customer.locator('input[name="beneficiary"]').fill('Estúdio Lumen SL')
  await customer.locator('input[name="amount"]').fill('1500')
  await customer.locator('input[name="description"]').fill('Projeto de remodelação')
  await customer.getByRole('button', { name: 'Continuar' }).click()
  await expect(customer.getByText(/outros bancos/)).toBeVisible()
  await customer.getByTestId('confirm-transfer').click()
  await expect(customer.getByTestId('transfer-result')).toContainText('Transferência em análise')
  await expect(customer.getByTestId('transfer-result')).toContainText('Primeira transferência para este IBAN')

  const staff = await browser.newPage()
  await login(staff, 'helena')
  const item = staff.getByTestId('review-item').filter({ hasText: 'Estúdio Lumen SL' })
  await expect(item).toBeVisible()
  await item.getByRole('button', { name: 'Aprovar' }).click()
  await expect(item).toHaveCount(0)

  await staff.getByRole('tab', { name: 'Reconciliação' }).click()
  await expect(staff.getByText('O razão está equilibrado')).toBeVisible()

  await customer.getByRole('link', { name: 'Histórico' }).click()
  await expect(customer.getByRole('row', { name: /Estúdio Lumen SL/ })).toContainText('Concluída')
})

test('clientes não acedem ao backoffice', async ({ page }) => {
  await login(page, 'bruno')
  const status = await page.evaluate(async () => {
    const key = Object.keys(sessionStorage).find((k) => k.startsWith('oidc.user'))!
    const token = JSON.parse(sessionStorage.getItem(key)!).access_token
    const res = await fetch('/api/admin/overview', { headers: { Authorization: `Bearer ${token}` } })
    return res.status
  })
  expect(status).toBe(403)
})
