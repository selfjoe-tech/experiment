import { Suspense } from "react";
import UploadPage from "./UploadPage";
import { redirect } from "next/navigation";
import { getUserIdFromCookies } from "@/lib/actions/auth";


import {createClient} from "@/lib/supabase/server";
import {getRoom,canPost,roomUrl} from "@/lib/communities";

export default async function PageUpload({searchParams}:{searchParams:Promise<{community?:string}>}) {
  // Direct upload links replace the old login-confirmation modal.
  // Keep unauthenticated visitors on the existing sign-in flow.
  if (!(await getUserIdFromCookies())) redirect("/auth/login");
  const {community}=await searchParams;
  const destination=community!==undefined?await getRoom(await createClient(),community):null;
  if(community!==undefined&&!destination)redirect("/communities");
  if(destination&&!canPost(destination.role,destination.room))redirect(roomUrl(destination.room.slug));
  return (
        <Suspense>
      <UploadPage key={community} room={destination?.room} />
    </Suspense>
  )



}