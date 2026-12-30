import "server-only";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

type Message = {
  id: string;
  conversation_id: string;
  created_at: string;
  seq: number;
  version: number;
  sender: string;
  unsent_at: string | null;
  envelope: string;
};
export async function consoleThread(
  actor: string,
  rid: string,
  operation: "key" | "fetch" | "read" | "reply",
  args: Record<string, unknown>,
) {
  if (![actor, rid].every((v) => typeof v === "string" && /^[a-f0-9-]{36}$/.test(v)))
    throw Error("Invalid conversation");
  const { data, error } = await getSupabaseAdmin().rpc("console_thread", { actor, rid, operation, args });
  if (error) throw Error("Conversation unavailable");
  return data;
}
export async function openThread(actor: string, rid: string, before?: number, keyOnly = false) {
  const result = await consoleThread(actor, rid, keyOnly ? "key" : "fetch", { before });
  const bytes = Uint8Array.from(Buffer.from(result.key, "base64"));
  try {
    const key = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["decrypt", "encrypt"]);
    return { items: (result.items ?? []) as Message[], peer: String(result.peer), key };
  } finally {
    bytes.fill(0);
  }
}
