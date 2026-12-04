/**
 * One-time welcome after sign-in. The auth actions set this cookie on a
 * successful login/sign-up; the dashboard reads and deletes it on first paint.
 * It carries no identity — only "back" or "new" — and expires in 2 minutes.
 */
export const WELCOME_COOKIE = "tq-welcome";
export const WELCOME_MAX_AGE = 120;

export const welcomeCookie = (kind: "back" | "new") => ({
  name: WELCOME_COOKIE,
  value: kind,
  maxAge: WELCOME_MAX_AGE,
  path: "/",
  sameSite: "lax" as const,
  httpOnly: false, // read once by the browser, then deleted
  secure: process.env.NODE_ENV === "production",
});
