import { Suspense } from "react";
import UploadPage from "./UploadPage";
import { redirect } from "next/navigation";
import { getUserIdFromCookies } from "@/lib/actions/auth";


export default async function PageUpload() {
  // Direct upload links replace the old login-confirmation modal.
  // Keep unauthenticated visitors on the existing sign-in flow.
  if (!(await getUserIdFromCookies())) redirect("/auth/login");
  return (
        <Suspense>
      <UploadPage />
    </Suspense>
  )



}