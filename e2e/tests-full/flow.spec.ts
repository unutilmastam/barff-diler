/**
 * B20: to'liq oqim — haqiqiy API + MySQL (scripts/e2e-full.sh). Barcha ma'lumot — MOCK seed.
 *  1) Agent yangi magazin qo'shadi (GPS + qo'lda manzil) va buyurtma oladi → ombor admin kutmasdan
 *     yig'adi → kuryerga beradi → kuryer qabul qiladi, topshiradi (naqd) va chek beradi →
 *     agentda "Yetkazildi", magazin qarzi 0, faoliyat hisobotida har bir harakat bor.
 *  2) Admin "Admin tasdig'i majburiy" ni yoqadi → ombor yangi buyurtmani ko'rmaydi → admin
 *     tasdiqlaydi → ombor yig'ishni boshlaydi.
 * Xarita (Yandex) CI'da yuklanmaydi — kalit yo'q; manzil GPS + qo'lda kiritiladi.
 */
import {
  expect,
  request as apiRequest,
  test,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';

const PASSWORD = 'barff-mock-2026';
const PHONE = {
  admin: '+998900000001',
  warehouse: '+998900000003',
  courier1: '+998900000004',
  agent1: '+998900000011',
};
const HERE = { latitude: 37.2242, longitude: 67.2783, accuracy: 8 };

/** B25: Agent / Ombor / Kuryer — login'dan oldin admin bergan maxfiy kod (production'da yoqiq). */
const CODES: Record<string, { phone: string; code: string }> = {
  diler: { phone: PHONE.agent1, code: '40719' },
  ombor: { phone: PHONE.warehouse, code: '30517' },
  kuryer: { phone: PHONE.courier1, code: '61842' },
};

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const api = await apiRequest.newContext({ baseURL: `${process.env.E2E_API_URL ?? ''}/api/v1/` });
  const login = await api.post('auth/login', { data: { login: PHONE.admin, password: PASSWORD } });
  expect(login.ok()).toBe(true);
  const { accessToken } = (await login.json()) as { accessToken: string };
  const headers = { authorization: `Bearer ${accessToken}` };
  const users = (await (await api.get('admin/users', { headers })).json()) as {
    items: { id: string; phone: string | null }[];
  };
  for (const { phone, code } of Object.values(CODES)) {
    const u = users.items.find((i) => i.phone === phone);
    const res = await api.post(`admin/users/${u?.id ?? ''}/access-code`, {
      headers,
      data: { code },
    });
    expect(res.ok(), await res.text()).toBe(true);
  }
  await api.dispose();
});

async function open(browser: Browser, app: string, phone: string, width = 390) {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: width < 768,
    permissions: ['geolocation'],
    geolocation: HERE,
  });
  const page = await ctx.newPage();
  await page.goto(`/${app}/`);
  const access = CODES[app];
  if (access) {
    await page.getByLabel('Maxfiy kod (5 raqam)').fill(access.code);
  }
  await page.getByRole('textbox', { name: 'Telefon raqami' }).fill(phone.replace('+998', ''));
  await page.getByRole('textbox', { name: 'Parol', exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Parol', exact: true })).toBeHidden();
  return page;
}

/**
 * Surish tugmasini klaviatura bilan ishga tushirish. Sahifa hali tayyor bo'lmasa
 * birinchi Enter yo'qolishi mumkin — natija (`done`) ko'rinmaguncha qayta urinadi.
 */
async function swipe(page: Page, name: RegExp, done: Locator) {
  const handle = page.getByRole('button', { name });
  await expect(async () => {
    if (await handle.isVisible()) {
      await handle.focus();
      await page.keyboard.press('Enter');
    }
    await expect(done).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}

/** Katalogda Olma + Anor, har biridan 5 blok (minimal buyurtma 500 000 so'm) → yuborish. */
async function placeOrder(agent: Page): Promise<string> {
  await agent.getByRole('button', { name: "Olma sharbati 350 ml — savatga qo'shish" }).click();
  await agent.getByRole('button', { name: "Anor sharbati 350 ml — savatga qo'shish" }).click();
  for (let i = 0; i < 4; i += 1) {
    await agent.getByRole('button', { name: "Ko'paytirish" }).nth(0).click();
    await agent.getByRole('button', { name: "Ko'paytirish" }).nth(1).click();
  }
  await agent.getByRole('link', { name: /Savatga o'tish/ }).click();
  await agent
    .getByRole('link', { name: 'Rasmiylashtirish' })
    .or(agent.getByRole('button', { name: 'Rasmiylashtirish' }))
    .first()
    .click();
  await expect(agent.getByRole('heading', { name: 'Rasmiylashtirish' })).toBeVisible();
  await swipe(
    agent,
    /Omborga yuborish/,
    agent.getByRole('heading', { name: 'Buyurtma yuborildi' }),
  );
  const number = (await agent.getByText(/^BRF-\d{6}-\d{4}$/).textContent()) ?? '';
  expect(number).toMatch(/^BRF-\d{6}-\d{4}$/);
  return number;
}

/** Ombor kartasidagi qisqa raqam: BRF-261211-0001 → #261211-0001. */
const short = (number: string) => number.replace('BRF-', '#');

async function systemSettings(admin: Page) {
  await admin.goto('/admin/system-settings');
  await expect(admin.getByRole('heading', { name: 'Buyurtma jarayoni' })).toBeVisible();
}

test('agent → ombor → kuryer → yetkazildi: balans, chek va faoliyat hisoboti', async ({
  browser,
}) => {
  // B43: cheklar standart yoqiq (migratsiya 0018) — admin sozlamasida shunday ko'rinadi.
  const admin = await open(browser, 'admin', PHONE.admin, 1280);
  await systemSettings(admin);
  await expect(admin.getByRole('switch', { name: 'Kuryer cheki (yetkazish)' })).toBeChecked();

  // 1. Agent: yangi magazin (GPS + manzil) → buyurtma
  const agent = await open(browser, 'diler', PHONE.agent1);
  await agent.goto('/diler/shops');
  await agent.getByRole('button', { name: 'Yangi magazin' }).first().click();
  const form = agent.getByRole('dialog');
  await form.getByRole('textbox', { name: 'Magazin nomi' }).fill('MOCK E2E Yangi market');
  await form
    .getByRole('textbox', { name: 'Egasining ismi va familiyasi' })
    .fill('MOCK Sinov Egasi');
  await form.getByRole('textbox', { name: 'Telefon', exact: true }).fill('901112233');
  await form
    .getByRole('textbox', { name: 'Manzil', exact: true })
    .fill('MOCK Termiz, Al-Hakim at-Termiziy ko‘chasi, 15-uy');
  await form.getByRole('button', { name: 'Shu manzilni tanlash' }).click();
  await form.getByRole('textbox', { name: "Mo'ljal" }).fill('MOCK bozor yonida');
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(agent.getByText("Magazin qo'shildi")).toBeVisible();
  await expect(
    agent.getByRole('heading', { level: 1, name: 'MOCK E2E Yangi market' }),
  ).toBeVisible();
  const shopUrl = agent.url();
  await agent.getByRole('button', { name: 'Buyurtma olish' }).click();
  const number = await placeOrder(agent);
  await expect(agent.getByText("1 380 000 so'm")).toBeVisible();

  // 2. Ombor: admin kutmasdan qabul → yig'ish → tayyor → kuryerga berish
  const wh = await open(browser, 'ombor', PHONE.warehouse);
  await expect(wh.getByText(short(number))).toBeVisible();
  await wh.getByRole('button', { name: "Qabul qilib yig'ish" }).click();
  await expect(wh.getByRole('heading', { name: `Yig'ish · ${number}` })).toBeVisible();
  await wh.getByRole('button', { name: /Olma sharbati 350 ml — olindi/ }).click();
  await wh.getByRole('button', { name: /Anor sharbati 350 ml — olindi/ }).click();
  await wh.getByRole('button', { name: 'Tayyor', exact: true }).click();
  await expect(wh.getByText(`${number} tayyor`)).toBeVisible();
  // B38: "Tayyor" dan keyin kuryer tanlash oynasi o'zi ochiladi.
  const sheet = wh.getByRole('dialog');
  await sheet.getByRole('button', { name: /MOCK Kuryer 1/ }).click();
  await sheet.getByRole('button', { name: 'Kuryerga berish' }).click();
  await expect(wh.getByText('Buyurtma kuryerga berildi')).toBeVisible();

  // 3. Kuryer: qabul → yo'lda → topshirish (naqd) → chek
  const courier = await open(browser, 'kuryer', PHONE.courier1);
  await courier.getByRole('link', { name: 'Buyurtmalar' }).click();
  await courier.locator('#tasks').getByText('MOCK E2E Yangi market').click();
  await swipe(
    courier,
    /Surib qabul qiling/,
    courier.getByRole('button', { name: "Yo'lga chiqdim" }),
  );
  await courier.getByRole('button', { name: "Yo'lga chiqdim" }).click();
  await courier.getByRole('link', { name: /Topshirish/ }).click();
  await expect(courier.getByLabel('Olingan naqd')).toHaveValue('1 380 000');
  await swipe(courier, /Surib topshiring/, courier.getByRole('heading', { name: 'Topshirildi!' }));
  await courier.getByRole('button', { name: 'Chek berish' }).click();
  const receipt = courier.getByRole('dialog');
  await expect(receipt.getByText(number).first()).toBeVisible();
  await courier.screenshot({ path: test.info().outputPath('kuryer-chek.png') });
  await courier.keyboard.press('Escape');

  // B44/B45: Hujjatlar — nakladnoy (pdf.js rasm) va saqlangan yetkazish cheki.
  await courier.goBack();
  const docs = courier.getByRole('heading', { name: 'Hujjatlar' });
  await docs.scrollIntoViewIfNeeded();
  await expect(courier.getByRole('button', { name: /Yetkazish \(sotuv\) cheki/ })).toBeVisible();
  await courier.getByRole('button', { name: /^Nakladnoy Ombor/ }).click();
  const inv = courier.getByRole('dialog');
  await expect(inv.getByRole('img', { name: /Nakladnoy ko'rinishi/ }).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(inv.getByRole('button', { name: 'Printerdan chiqarish' })).toBeEnabled();
  await courier.screenshot({ path: test.info().outputPath('kuryer-nakladnoy.png') });
  await courier.keyboard.press('Escape');

  // 4. Agent: "Yetkazildi", magazin qarzi 0 (naqd to'liq olindi)
  await agent.goto('/diler/orders');
  const row = agent.getByRole('link').filter({ hasText: short(number) });
  await expect(row.getByText('Yetkazildi')).toBeVisible();
  await agent.goto(shopUrl);
  await expect(agent.getByText('Qarz', { exact: true })).toBeVisible();
  await expect(agent.getByText('Qarz', { exact: true }).locator('..')).toContainText("0 so'm");

  // 5. Admin: faoliyat hisobotida har bir xodimning harakati
  await admin.goto('/admin/activity');
  const card = (name: string) => admin.getByRole('listitem').filter({ hasText: name });
  await expect(card('MOCK Agent Jasur')).toContainText(/[1-9]\d* harakat/);
  await expect(card('MOCK Omborchi')).toContainText(/[1-9]\d* harakat/);
  await expect(card('MOCK Kuryer 1')).toContainText(/[1-9]\d* harakat/);
  await expect(card('MOCK Kuryer 1')).toContainText("1 380 000 so'm");
  await admin.getByRole('tab', { name: 'Jonli lenta' }).click();
  await expect(admin.getByText(number).first()).toBeVisible();
});

/** Sozlama serverda saqlanganini kutish (aks holda buyurtma eski sozlama bilan yaratilishi mumkin). */
function saved(page: Page) {
  return page.waitForResponse(
    (r) => r.url().includes('/admin/settings/orders') && r.request().method() === 'PUT' && r.ok(),
  );
}

test("admin tasdig'i yoqilgan: ombor faqat tasdiqlangandan keyin oladi", async ({ browser }) => {
  const admin = await open(browser, 'admin', PHONE.admin, 1280);
  await systemSettings(admin);
  const gate = admin.getByRole('switch', { name: "Admin tasdig'i majburiy" });
  await expect(gate).not.toBeChecked();
  await Promise.all([saved(admin), gate.click()]);
  await expect(gate).toBeChecked();

  const agent = await open(browser, 'diler', PHONE.agent1);
  // B41: o'rtadagi "+ Yangi buyurtma" → katalog → "Magazin tanlang".
  await agent.getByRole('link', { name: 'Yangi buyurtma' }).first().click();
  await agent.getByRole('button', { name: /Magazin tanlang/ }).click();
  await agent
    .getByRole('dialog')
    .getByRole('button', { name: /Mehrob market/ })
    .first()
    .click();
  const number = await placeOrder(agent);

  const wh = await open(browser, 'ombor', PHONE.warehouse);
  await expect(wh.getByRole('heading', { name: 'Navbat' })).toBeVisible();
  await expect(wh.getByText("Admin tasdig'i yoqilgan")).toBeVisible();
  await expect(wh.getByText(short(number))).toBeHidden();

  await admin.goto('/admin/orders');
  await admin.locator('[data-order-card]').filter({ hasText: number }).first().click();
  await admin.getByRole('button', { name: 'Tasdiqlash', exact: true }).click();
  await expect(admin.getByText('Buyurtma tasdiqlandi')).toBeVisible();

  await wh.reload();
  await expect(wh.getByText(short(number))).toBeVisible();
  await wh.getByRole('button', { name: "Qabul qilib yig'ish" }).click();
  await expect(wh.getByRole('heading', { name: `Yig'ish · ${number}` })).toBeVisible();

  // Sozlamani qaytarish (standart — o'chiq).
  await systemSettings(admin);
  await Promise.all([
    saved(admin),
    admin.getByRole('switch', { name: "Admin tasdig'i majburiy" }).click(),
  ]);
  await expect(admin.getByRole('switch', { name: "Admin tasdig'i majburiy" })).not.toBeChecked();
});

test('B63: kompyuterda hujjatlar qurilmaga saqlanadi va internetsiz ochiladi', async ({
  browser,
}) => {
  const admin = await open(browser, 'admin', PHONE.admin, 1280);
  await admin.goto('/admin/settings');
  await admin.getByRole('button', { name: /Hujjatlarni qurilmada saqlash/ }).click();
  const dialog = admin.getByRole('dialog');
  await expect(dialog.getByRole('switch', { name: 'Avtomatik saqlash' })).toBeChecked();
  // Fon sinxroni yoki "Hozir yangilash" — birinchi buyurtmadagi hujjatlar yuklanadi.
  const stats = dialog.getByText(/\d+ ta buyurtma · \d+ ta fayl/);
  if (!(await stats.isVisible().catch(() => false))) {
    await dialog.getByRole('button', { name: 'Hozir yangilash' }).first().click();
  }
  await expect(stats).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText(/Oxirgi yangilash/)).toBeVisible({ timeout: 30_000 });
  const saved = await admin.evaluate(async () => {
    const c = await caches.open('barff-docs-v1');
    return (await c.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(
    saved.some((p) => p.endsWith('/invoice.pdf')),
    saved.join(', '),
  ).toBe(true);
  const invoice = saved.find((p) => p.endsWith('/invoice.pdf')) ?? '';

  // Internet yo'q — saqlangan nakladnoy qurilmada butun (PDF).
  await admin.context().setOffline(true);
  const head = await admin.evaluate(async (key) => {
    const c = await caches.open('barff-docs-v1');
    const res = await c.match(`${location.origin}${key}`);
    return res ? (await res.text()).slice(0, 4) : null;
  }, invoice);
  expect(head).toBe('%PDF');
  await admin.context().setOffline(false);
  await admin.context().close();
});
