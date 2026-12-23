import { redirect } from "next/navigation";
import { getUserIdFromCookies } from "@/lib/actions/auth";
import LinkImporter from "./LinkImporter";

export default async function ImportPage() {
  const viewerId = await getUserIdFromCookies();
  if (!viewerId) redirect("/auth/login?redirect=/upload/import/x");
  return <LinkImporter viewerId={viewerId} />;
}
