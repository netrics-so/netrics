import type { Browser, BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";

import { shellDe } from "../../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../../apps/web/src/messages/shell/en.ts";
import {
  authText,
  createAccount,
  nameWorkspace,
  newAccount,
  newWorkspaceText,
  signUpThroughPage,
  type Account,
} from "../support/entry.ts";
import { hydrated } from "../support/hydrated.ts";
import type { Locale } from "../support/labels.ts";
import { confirmInDatabase, mailCount, waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { ownerUrl } from "../support/owner-db.ts";
import { gotoReady } from "../support/ready.ts";
import { expect, localeOf, mailSubject, newContext, test } from "./fixtures.ts";

// Confirm your address (stage 4 of milestone 18, Task 12; spec "Confirm
// your address", Review Focus 1 to 3): the step on `/`, the mailed link's
// page, resend and "Wrong address?", on the stack that sends mail, where
// the gate is on.
//
// The send budget (5 mails in 15 minutes per account and per client
// address) is never reset or bypassed: every test is a client address of
// its own (the `test` of fixtures.ts sends one through the product's own
// proxy setting) and signs up accounts of its own, and every second
// context (newContext) is another address. So no test meets another's
// budget or an earlier run's, in any order. The pin that the address
// reaches the API: "a second test's first resend passes after this test
// used its five".

const confirmText = (locale: Locale) => authText(locale).confirmAddress;

/** `/`'s confirm step: its title, as the page's h1. */
const stepTitle = (page: Page, locale: Locale) =>
  page.getByRole("heading", { level: 1, name: confirmText(locale).title });

/** The confirmation mail to `email` (`after`: skip that many earlier mails). */
function confirmationMail(email: string, locale: Locale, after = 0) {
  return waitForMail(email, {
    subject: mailSubject(locale, "verification"),
    after,
  });
}

/** Signs `account` up on /signup and waits for the confirm step on `/`. */
async function signUpToStep(page: Page, locale: Locale, account: Account) {
  await signUpThroughPage(page, locale, account);
  await expect(stepTitle(page, locale)).toBeVisible();
  await hydrated(stepButton(page, locale, "check"));
}

function stepButton(
  page: Page,
  locale: Locale,
  which: "check" | "resend" | "change",
) {
  return page.getByRole("button", {
    name: confirmText(locale)[which],
    exact: true,
  });
}

/** POST /v1/workspaces from `page`'s context: the answer's status. */
async function createStatus(page: Page): Promise<number> {
  const response = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Gate check" },
  });
  return response.status();
}

/** POST /v1/me/email-confirmation from `page`'s context (a resend). */
async function resendStatus(page: Page): Promise<number> {
  const response = await page.request.post("/v1/me/email-confirmation", {
    headers: { origin: ORIGIN },
    data: {},
  });
  return response.status();
}

/** Opens a mailed (or made-up) link and waits until "Confirm address" answers. */
async function openLink(page: Page, locale: Locale, link: string) {
  await page.goto(link);
  const button = page.getByRole("button", {
    name: confirmText(locale).confirm,
    exact: true,
  });
  await hydrated(button);
  return button;
}

/** Presses "Confirm address" and waits for the API's answer. */
async function press(page: Page, locale: Locale): Promise<number> {
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/v1/email-confirmation",
  );
  await page
    .getByRole("button", { name: confirmText(locale).confirm, exact: true })
    .click();
  return (await answered).status();
}

/** The "link no longer works" page as text, to compare two of them. */
async function invalidPage(page: Page, locale: Locale) {
  const state = page.getByTestId("confirm-invalid");
  await expect(
    state.getByRole("heading", {
      level: 1,
      name: confirmText(locale).invalidTitle,
    }),
  ).toBeVisible();
  return state.innerText();
}

/** Sets the account's flag back to unconfirmed (a stale tab's world). */
async function unconfirmInDatabase(email: string): Promise<void> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql`
      update auth."user" set email_verified = false
      where email = ${email.toLowerCase()}
      returning id`;
    expect(rows).toHaveLength(1);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function withContext<T>(
  browser: Browser,
  locale: Locale,
  body: (page: Page, context: BrowserContext) => Promise<T>,
): Promise<T> {
  const context = await newContext(browser, locale);
  try {
    return await body(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

test("sign up; / shows the step and POST /v1/workspaces answers 403", async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(
    page.getByText(
      t.description.replace("{email}", account.email.toLowerCase()),
    ),
  ).toBeVisible();
  await expect(page.getByText(t.help)).toBeVisible();
  await expect(page.getByTestId("entry-account")).toContainText(
    account.email.toLowerCase(),
  );
  // `?new` shows the step too, and the server refuses the create call.
  await page.goto("/?new=1");
  await expect(stepTitle(page, locale)).toBeVisible();
  expect(await createStatus(page)).toBe(403);
  // The sign-up's own mail is there.
  const mail = await confirmationMail(account.email, locale);
  expect(mail.link).toMatch(
    new RegExp(`^${ORIGIN}/confirm-email\\?token=[^&]+$`),
  );
});

test("opening the link confirms nothing: the API still answers 403", async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  const { link } = await confirmationMail(account.email, locale);
  await openLink(page, locale, link);
  await expect(
    page.getByRole("heading", { level: 1, name: t.title }),
  ).toBeVisible();
  await expect(page.getByText(t.landingText)).toBeVisible();
  // Nothing in the block says whose address the token is for (the footer
  // names this browser's session, which happens to be the same here).
  await expect(page.getByTestId("entry-block")).not.toContainText(
    account.email.toLowerCase(),
  );
  expect(await createStatus(page)).toBe(403);
  const me = await page.request.get("/v1/me");
  expect(
    ((await me.json()) as { user: { emailConfirmed: boolean } }).user,
  ).toMatchObject({ emailConfirmed: false });
});

test('the button confirms; / is "Name your workspace"; the first run goes on to the Overview', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  const { link } = await confirmationMail(account.email, locale);
  await openLink(page, locale, link);
  expect(await press(page, locale)).toBe(200);
  // Same account: on to `/`, in place of the link's entry.
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(
    page.getByRole("heading", { level: 1, name: authText(locale).home.title }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/token=/);
  await page.goto("/");
  await nameWorkspace(page, locale, "Confirmed studio");
});

test('the link in a second, signed-out context says "Sign in to go on" and that context has no session', async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  const { link } = await confirmationMail(account.email, locale);
  const email = account.email.toLowerCase();
  await withContext(browser, locale, async (other, context) => {
    await openLink(other, locale, link);
    expect(await press(other, locale)).toBe(200);
    const done = other.getByTestId("confirm-done");
    await expect(
      done.getByRole("heading", { level: 1, name: t.doneTitle }),
    ).toBeVisible();
    await expect(done).toContainText(
      t.doneSignedOut.replace("{confirmed}", email),
    );
    await expect(done.getByRole("link", { name: t.signIn })).toBeFocused();
    // The token left the address bar; the link signed nobody in.
    await expect(other).toHaveURL(`${ORIGIN}/confirm-email`);
    expect((await other.request.get("/v1/me")).status()).toBe(401);
    expect(
      (await context.cookies()).filter((c) => c.name.includes("session")),
    ).toEqual([]);
    await done.getByRole("link", { name: t.signIn }).click();
    await expect(other).toHaveURL(/\/login$/);
  });
  // The signed-up browser notices it when the window gets the focus back.
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByRole("heading", { level: 1, name: authText(locale).home.title }),
  ).toBeVisible();
});

test("A's link in B's browser confirms A, names both addresses, stays on the page, and after \"Continue as B\" B's own step is still there", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const a = newAccount(locale);
  await signUpToStep(page, locale, a);
  const { link } = await confirmationMail(a.email, locale);
  await withContext(browser, locale, async (b) => {
    const accountB = newAccount(locale);
    await signUpToStep(b, locale, accountB);
    await openLink(b, locale, link);
    expect(await press(b, locale)).toBe(200);
    const done = b.getByTestId("confirm-done");
    const continueAs = done.getByRole("link", {
      name: t.continueAs.replace("{signedIn}", accountB.email.toLowerCase()),
    });
    await expect(done).toContainText(
      `${t.doneOther.replace("{confirmed}", a.email.toLowerCase())} ${t.signedInHere.replace("{signedIn}", accountB.email.toLowerCase())}`,
    );
    await expect(continueAs).toBeFocused();
    await expect(
      done.getByRole("button", {
        name: t.switchAccount.replace("{confirmed}", a.email.toLowerCase()),
      }),
    ).toBeVisible();
    // It stays: no navigation by itself, the token out of the address bar.
    await expect(b).toHaveURL(`${ORIGIN}/confirm-email`);
    await b.waitForLoadState("networkidle");
    await expect(b).toHaveURL(`${ORIGIN}/confirm-email`);
    // B's session is B's, still unconfirmed.
    expect(await createStatus(b)).toBe(403);
    await continueAs.click();
    await expect(b).toHaveURL(`${ORIGIN}/`);
    await expect(stepTitle(b, locale)).toBeVisible();
  });
  // A is confirmed: "I have confirmed" in A's browser shows the name form.
  await stepButton(page, locale, "check").click();
  await expect(
    page.getByRole("heading", { level: 1, name: authText(locale).home.title }),
  ).toBeVisible();
});

test("a used link and a made-up token show the same page", async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  const { link } = await confirmationMail(account.email, locale);
  await openLink(page, locale, link);
  expect(await press(page, locale)).toBe(200);
  await expect(page).toHaveURL(`${ORIGIN}/`);
  // Pressed a second time: the one answer.
  await openLink(page, locale, link);
  expect(await press(page, locale)).toBe(400);
  const used = await invalidPage(page, locale);
  await expect(page).toHaveURL(`${ORIGIN}/confirm-email`);
  await openLink(page, locale, "/confirm-email?token=made-up-token");
  expect(await press(page, locale)).toBe(400);
  expect(await invalidPage(page, locale)).toBe(used);
  // Without a token: the same page, no request.
  await page.goto("/confirm-email");
  expect(await invalidPage(page, locale)).toBe(used);
  expect(used).not.toContain("@");
});

test('"Send the link again" brings a second mail and the button waits 60 seconds', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const account = newAccount(locale);
  await page.clock.install();
  await signUpToStep(page, locale, account);
  await confirmationMail(account.email, locale);
  const resend = stepButton(page, locale, "resend");
  await resend.click();
  const second = await confirmationMail(account.email, locale, 1);
  expect(second.link).toMatch(/\/confirm-email\?token=/);
  await expect(page.getByTestId("notice-title")).toHaveText(
    t.resent.replace("{email}", account.email.toLowerCase()),
  );
  await expect(resend).toHaveAttribute("aria-disabled", "true");
  await expect(resend).toHaveAccessibleDescription(
    t.cooldown.replace("{seconds}", "60"),
  );
  await page.clock.fastForward(55_000);
  await expect(resend).toHaveAttribute("aria-disabled", "true");
  await page.clock.fastForward(6_000);
  await expect(resend).not.toHaveAttribute("aria-disabled", "true");
  expect(await mailCount(account.email)).toBe(2);
});

test('the sixth send says "Too many mails for now"', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  // The sign-up's mail was the first; four more through the route.
  for (let send = 2; send <= 5; send += 1)
    expect(await resendStatus(page)).toBe(204);
  await confirmationMail(account.email, locale, 4);
  await stepButton(page, locale, "resend").click();
  const banner = page.getByTestId("entry-banner");
  await expect(banner).toHaveText(confirmText(locale).tooMany);
  await expect(banner).toBeFocused();
  expect(await mailCount(account.email)).toBe(5);
});

test("a second test's first resend passes after this test used its five", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const first = newAccount(locale);
  await signUpToStep(page, locale, first);
  for (let send = 2; send <= 5; send += 1)
    expect(await resendStatus(page)).toBe(204);
  expect(await resendStatus(page)).toBe(429);
  // Another client address with another account: its own budget. Were
  // the address not to reach the API, both would be one (the web
  // server's) and this would be 429.
  await withContext(browser, locale, async (other) => {
    const second = newAccount(locale);
    await signUpToStep(other, locale, second);
    await stepButton(other, locale, "resend").click();
    await confirmationMail(second.email, locale, 1);
    await expect(other.getByTestId("entry-banner")).toHaveCount(0);
  });
});

test("a signed-out POST to /api/auth/send-verification-email answers 404 and no mail arrives", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  await confirmationMail(account.email, locale);
  await withContext(browser, locale, async (stranger) => {
    const response = await stranger.request.post(
      "/api/auth/send-verification-email",
      {
        headers: { origin: ORIGIN },
        data: { email: account.email, callbackURL: "/" },
      },
    );
    expect(response.status()).toBe(404);
  });
  // A mail sent after it arrives; it is the second, not the third.
  expect(await resendStatus(page)).toBe(204);
  await confirmationMail(account.email, locale, 1);
  expect(await mailCount(account.email)).toBe(2);
});

test('"Wrong address?" moves the account: the new mail arrives at the new address, the old address gets none, the sentence names the new one', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  const old = await confirmationMail(account.email, locale);
  await page.getByText(t.wrongAddress, { exact: true }).click();
  const field = page.getByLabel(authText(locale).authFields.email, {
    exact: true,
  });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(account.email.toLowerCase());
  // Selected: typing replaces it.
  const moved = newAccount(locale).email;
  await page.keyboard.type(moved.toUpperCase());
  await page.keyboard.press("Enter");
  await expect(
    page.getByText(t.description.replace("{email}", moved)),
  ).toBeVisible();
  await expect(page.getByTestId("entry-account")).toContainText(moved);
  await confirmationMail(moved, locale);
  expect(await mailCount(account.email)).toBe(1);
  // The old address's link no longer works.
  await openLink(page, locale, old.link);
  expect(await press(page, locale)).toBe(400);
  await invalidPage(page, locale);
});

test("an address that has an account is refused with the one message", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = confirmText(locale);
  const taken = newAccount(locale);
  await withContext(browser, locale, (other) =>
    createAccount(other, locale, taken),
  );
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  await page.getByText(t.wrongAddress, { exact: true }).click();
  const field = page.getByLabel(authText(locale).authFields.email, {
    exact: true,
  });
  for (const typed of [taken.email, "not an address"]) {
    await field.fill(typed);
    await stepButton(page, locale, "change").click();
    await expect(page.getByText(t.unusable, { exact: true })).toBeVisible();
    await expect(field).toBeFocused();
  }
  await expect(
    page.getByText(
      t.description.replace("{email}", account.email.toLowerCase()),
    ),
  ).toBeVisible();
  expect(await mailCount(taken.email)).toBe(1);
});

test("a stale name form in a second tab that meets 403 reloads into the step", async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const form = newWorkspaceText(locale);
  const account = newAccount(locale);
  await signUpToStep(page, locale, account);
  // The form as a tab shows it while the account reads as confirmed …
  await confirmInDatabase(account.email);
  await page.reload();
  const create = page.getByRole("button", { name: form.create });
  await hydrated(create);
  // … and the world changes under it.
  await unconfirmInDatabase(account.email);
  await page.getByLabel(form.name, { exact: true }).fill("Stale studio");
  await create.click();
  await expect(stepTitle(page, locale)).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(page.getByTestId("entry-banner")).toHaveCount(0);
});

test("the shell's New workspace flyout meets 403 and goes to /?new=1, where the step is", async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const shell = (locale === "de" ? shellDe : shellEn).shell;
  const form = newWorkspaceText(locale);
  const account = newAccount(locale);
  // An account with a workspace from before mail was turned on.
  await signUpToStep(page, locale, account);
  await confirmInDatabase(account.email);
  const created = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Before mail" },
  });
  expect(created.status()).toBe(200);
  const { workspace } = (await created.json()) as {
    workspace: { id: string };
  };
  await unconfirmInDatabase(account.email);
  await gotoReady(page, `/workspaces/${workspace.id}/dashboards`);
  await page.getByTestId("workspace-switcher").click();
  await page
    .getByTestId("workspace-switcher-popover")
    .getByRole("button", { name: shell.switcher.newWorkspace })
    .click();
  const flyout = page.getByTestId("new-workspace-flyout");
  await flyout.getByLabel(form.name, { exact: true }).fill("After mail");
  await flyout.getByRole("button", { name: form.create }).click();
  await expect(page).toHaveURL(`${ORIGIN}/?new=1`);
  await expect(stepTitle(page, locale)).toBeVisible();
});
