import { requireAdmin } from "@/lib/server/requireAdmin";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { openThread } from "@/lib/server/consoleThread";
import { decryptAccountMessage } from "@/services/private-messaging/crypto.mjs";
import { downloadEncryptedPhoto } from "@/services/private-messaging/photo-storage.mjs";

export async function GET(request: Request) {
  await requireAdmin();
  const query = new URL(request.url).searchParams;
  const owner = query.get("owner") ?? "",
    room = query.get("room") ?? "",
    seq = Number(query.get("seq"));
  try {
    const { items, key, peer } = await openThread(owner, room, seq + 1);
    const row = items.find((r) => r.seq === seq);
    if (!row || row.unsent_at || ![owner, peer].includes(row.sender)) throw Error();
    const body = await decryptAccountMessage(key, row, row.envelope);
    const descriptor = body.photos[Number(query.get("index"))];
    const bytes = await downloadEncryptedPhoto(getSupabaseAdmin(), {
      conversationId: room,
      senderId: row.sender,
      descriptor,
    });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": descriptor.mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
