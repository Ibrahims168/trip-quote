import { NextResponse } from "next/server";
import { readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { db, firstReceipt, getConnectionById, logActivity, readSecrets, updateConfig } from "@/lib/integrations/server/connections";
import { linkCode } from "@/lib/integrations/server/providers";
import { parseCustomerStartPayload, sendTelegram, verifyTelegramSecret, type TeamChat } from "@/lib/integrations/server/providers/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TgChat { id: number; type: string; title?: string; username?: string; first_name?: string }
interface Update {
  update_id: number;
  message?: { chat: TgChat; text?: string };
  my_chat_member?: { chat: TgChat; new_chat_member?: { status?: string } };
}

const ok = () => NextResponse.json({ ok: true });

/** Telegram bot webhook. Verified with the secret token set at connect time. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!rateLimit(`tg-hook:${id}`, 120, 60_000).ok) return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const conn = await getConnectionById(id);
  if (!conn || conn.integration_id !== "telegram") return NextResponse.json({ error: "not found" }, { status: 404 });

  let secrets: { bot_token: string; webhook_secret: string };
  try { secrets = await readSecrets(conn); } catch { return NextResponse.json({ error: "unavailable" }, { status: 410 }); }
  if (!verifyTelegramSecret(req.headers.get("x-telegram-bot-api-secret-token"), secrets.webhook_secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const u = (await readJson(req, 64_000)) as Update | null;
  if (!u || typeof u.update_id !== "number") return ok();
  if (!(await firstReceipt(conn.id, `u:${u.update_id}`))) return ok(); // replay / Telegram retry

  const agency = conn.agency_id;
  const chats = ((conn.config.team_chats as TeamChat[] | undefined) ?? []).slice();
  const reply = (chatId: number, text: string) => sendTelegram(secrets.bot_token, String(chatId), text).catch(() => null);

  // Bot removed from a group → stop sending there.
  if (u.my_chat_member && ["left", "kicked"].includes(u.my_chat_member.new_chat_member?.status ?? "")) {
    const next = chats.filter((c) => c.id !== String(u.my_chat_member!.chat.id));
    if (next.length !== chats.length) {
      await updateConfig(conn, { team_chats: next });
      await logActivity({ agencyId: agency, kind: "configure", integrationId: "telegram", connectionId: conn.id, message: `Bot removed from “${u.my_chat_member.chat.title ?? "a chat"}”; team chat unlinked` });
    }
    return ok();
  }

  const msg = u.message;
  const text = msg?.text?.trim() ?? "";
  if (!msg || !text.startsWith("/")) return ok();
  const [rawCmd, ...rest] = text.split(/\s+/);
  const cmd = rawCmd!.split("@")[0]!.toLowerCase();
  const arg = rest.join(" ").trim();
  const { data: ag } = await db().from("agencies").select("name").eq("id", agency).maybeSingle();
  const agencyName = (ag?.name as string) ?? "your travel agency";

  if (cmd === "/start" && msg.chat.type === "private") {
    const customerId = arg ? parseCustomerStartPayload(conn.id, arg) : null;
    if (!customerId) {
      await reply(msg.chat.id, `Hi! This is ${agencyName}'s assistant. Ask your travel agent for your personal link to connect.`);
      return ok();
    }
    const { data: c } = await db().from("customers").update({ telegram_chat_id: String(msg.chat.id), telegram_linked_at: new Date().toISOString() })
      .eq("id", customerId).eq("agency_id", agency).select("full_name").maybeSingle();
    if (!c) { await reply(msg.chat.id, "This link is no longer valid. Ask your travel agent for a new one."); return ok(); }
    await logActivity({ agencyId: agency, kind: "consent", integrationId: "telegram", connectionId: conn.id, message: `${c.full_name} linked Telegram and agreed to receive messages` });
    await reply(msg.chat.id, `You're connected with ${agencyName}. We'll send trip updates here. Send /stop at any time to unsubscribe.`);
    return ok();
  }

  if (cmd === "/stop" && msg.chat.type === "private") {
    const { data: rows } = await db().from("customers").update({ telegram_chat_id: null, telegram_linked_at: null })
      .eq("agency_id", agency).eq("telegram_chat_id", String(msg.chat.id)).select("full_name");
    for (const r of rows ?? []) await logActivity({ agencyId: agency, kind: "consent", integrationId: "telegram", connectionId: conn.id, message: `${r.full_name} unsubscribed from Telegram messages` });
    await reply(msg.chat.id, "You've been unsubscribed. You won't receive messages here anymore.");
    return ok();
  }

  if (cmd === "/link") {
    const expected = String(conn.config.link_code ?? "");
    if (!expected || arg.toUpperCase() !== expected) { await reply(msg.chat.id, "That link code isn't valid. Copy the current code from TripQuote → Marketplace → Telegram."); return ok(); }
    if (chats.length >= 10) { await reply(msg.chat.id, "This bot is already linked to 10 chats. Unlink one in TripQuote first."); return ok(); }
    const title = msg.chat.title ?? msg.chat.username ?? msg.chat.first_name ?? "Chat";
    if (!chats.some((c) => c.id === String(msg.chat.id))) chats.push({ id: String(msg.chat.id), title: title.slice(0, 80), linked_at: new Date().toISOString() });
    await updateConfig(conn, { team_chats: chats, link_code: linkCode() }); // single-use code
    await logActivity({ agencyId: agency, kind: "configure", integrationId: "telegram", connectionId: conn.id, message: `Team chat “${title}” linked` });
    await reply(msg.chat.id, `Linked ✓ This chat will receive TripQuote alerts from ${agencyName}. Send /unlink to stop.`);
    return ok();
  }

  if (cmd === "/unlink") {
    const next = chats.filter((c) => c.id !== String(msg.chat.id));
    if (next.length !== chats.length) {
      await updateConfig(conn, { team_chats: next });
      await logActivity({ agencyId: agency, kind: "configure", integrationId: "telegram", connectionId: conn.id, message: `Team chat “${msg.chat.title ?? "chat"}” unlinked from Telegram` });
      await reply(msg.chat.id, "Unlinked. This chat won't receive TripQuote alerts anymore.");
    }
  }
  return ok();
}
