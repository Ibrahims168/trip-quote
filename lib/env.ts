/** Feature flags derived from environment configuration. Server-side only. */
export const integrations = {
  stripe: () => Boolean(process.env.STRIPE_SECRET_KEY),
  stripeWebhook: () => Boolean(process.env.STRIPE_WEBHOOK_SECRET),
  resend: () => Boolean(process.env.RESEND_API_KEY),
  openai: () => Boolean(process.env.OPENAI_API_KEY),
  serviceRole: () => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
};

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}
