
"use client";
import { XIcon } from "@/app/components/ui/ContactUs";
import StoryComposer from "@/app/components/stories/StoryComposer";

import { useRef, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import MediaDropzone from "@/app/components/upload/MediaDropzone";
import { Card } from "@/components/ui/card";
import { validateSelection } from "@/lib/carousels";
import CarouselUploadPreview from "@/app/components/upload/CarouselUploadPreview";
import { X, Loader2 } from "lucide-react";

import VideoTrimEditor from "@/app/components/upload/VideoTrimEditor";
import UploadFlow, {
  type ClipSelection,
  type ImageSelection,
} from "@/app/components/upload/UploadFlow";
import ImagePreviewer, {
  type ImagePreviewPayload,
} from "@/app/components/upload/ImagePreviewer";


import {
  uploadTrimmedVideo,
  uploadSingleImage,
  uploadCarousel,
} from "@/lib/client/mediaUploads";




const ACCENT = "pink";

type PostFlow =
  | { kind: "video"; clip: ClipSelection }
  | { kind: "images"; images: ImageSelection }
  | null;

import CommunityAvatar from "@/app/components/feed/CommunityAvatar";
import {roomUrl,type Community} from "@/lib/communities";
export default function UploadPage({room}:{room?:Community}) {
  const [flair,setFlair]=useState("");
  const community=room?{slug:room.slug,flair:flair||null}:undefined;
  const [storyMode,setStoryMode]=useState(false);
  useEffect(()=>{if(new URLSearchParams(window.location.search).get("story")==="1")setStoryMode(true);},[]);
  const router = useRouter();
  const sp = useSearchParams();

  // Only accept same-site destinations, never external post-upload redirects.
  const requestedRedirect = sp.get("redirect");
  const redirect = room ? roomUrl(room.slug) :
    requestedRedirect?.startsWith("/") &&
    !requestedRedirect.startsWith("//") &&
    !requestedRedirect.includes("\\")
      ? requestedRedirect
      : "/";

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("Preparing upload…");
  const [processingError, setProcessingError] =
    useState<string | null>(null);

  // Uploads are owned by /upload, never by the root layout.
  // Only protect a page reload/close while a transfer is genuinely active.
  const activeUploadRef = useRef(false);

  useEffect(() => {
    const warnWhileUploading = (event: BeforeUnloadEvent) => {
      if (!activeUploadRef.current || window.location.pathname !== "/upload") return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnWhileUploading);
    // A file dropped outside the picker must not replace the upload page.
    const preventFileNavigation = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("beforeunload", warnWhileUploading);
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, []);

  const runUploadOnPage = async (
    kind: "video" | "images" | "carousel",
    work: (controls: {
      onUploadProgress: (percent: number) => void;
      onStageChange: (stage: "preparing" | "uploading" | "saving") => void;
    }) => Promise<void>,
  ) => {
    if (activeUploadRef.current) {
      throw new Error("An upload is already running. Finish it before starting another.");
    }

    activeUploadRef.current = true;
    setProcessing(true);
    setProgress(0);
    setProcessingError(null);
    setProgressLabel("Preparing upload…");

    const subject = kind === "video" ? "video" : kind === "carousel" ? "carousel" : "image";
    try {
      await work({
        onUploadProgress: (percent) => {
          const safe = Math.max(0, Math.min(99, Math.round(percent)));
          setProgress((current) => Math.max(current, safe));
        },
        onStageChange: (stage) => {
          setProgressLabel(
            stage === "preparing" ? "Preparing upload…" :
            stage === "uploading" ? `Uploading ${subject}…` : `Saving ${subject}…`,
          );
        },
      });
    } catch (error) {
      activeUploadRef.current = false;
      setProcessing(false);
      setProcessingError(error instanceof Error ? error.message : "Upload failed. Please retry.");
      throw error;
    }

    // A successful media row save is the ONLY point at which redirect is
    // allowed. Clear the refresh guard before this deliberate navigation.
    activeUploadRef.current = false;
    setProgress(100);
    setProgressLabel("Upload complete. Redirecting…");
    router.replace(redirect);
  };

  const preparingVideoRef = useRef(false);

  // video
  const [videoFile, setVideoFile] =
    useState<File | null>(null);

  const [videoUrl, setVideoUrl] =
    useState<string | null>(null);

  // images
  const [imageFiles, setImageFiles] =
    useState<File[]>([]);

  // flow
  const [postFlow, setPostFlow] =
    useState<PostFlow>(null);

  // UX
  const [isPreparing, setIsPreparing] =
    useState(false);

  const [prepError, setPrepError] =
    useState<string | null>(null);

  const [prepTarget, setPrepTarget] = useState<
    "video" | "images" | null
  >(null);

  const [carouselFiles, setCarouselFiles] = useState<File[]>([]);

  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const onClose = () => {
    if (
      typeof window !== "undefined" &&
      window.history.length > 1
    ) {
      router.back();
    } else {
      router.replace(redirect);
    }
  };

 async function handlePickVideo(f: File) {
  if (preparingVideoRef.current || activeUploadRef.current) return;

  // Reset any previous upload flow or media selection.
  setPostFlow(null);
  setImageFiles([]);
  setCarouselFiles([]);
  setVideoFile(null);
  setVideoUrl(null);
  setPrepError(null);

  preparingVideoRef.current = true;
  setIsPreparing(true);
  setPrepTarget("video");

  let url: string | null = null;

  try {
    url = URL.createObjectURL(f);

    await ensureVideoUsable(url, {
      timeoutMs: 10000,
    });

    setVideoFile(f);
    setVideoUrl(url);
  } catch (err) {
    console.error(err);

    if (url) {
      URL.revokeObjectURL(url);
    }

    setVideoFile(null);
    setVideoUrl(null);

    setPrepError(
      "We couldn't load this video. Try another file (H.264/AAC MP4 is safest)."
    );
  } finally {
    preparingVideoRef.current = false;
    setIsPreparing(false);
    setPrepTarget(null);
  }
}

 function handlePickImages(picked: File[]) {
  if (picked.length === 0 || preparingVideoRef.current || activeUploadRef.current) return;

  // Reset any previous upload flow or media selection.
  setPostFlow(null);
  setVideoFile(null);
  setVideoUrl(null);
  setCarouselFiles([]);
  setPrepError(null);

  setImageFiles(picked);
}

  function handleMediaSelection(files: File[]) {
    if (!files.length || preparingVideoRef.current || activeUploadRef.current) return;
    setPrepError(null);
    const invalid=validateSelection(files);
    if(invalid){setPrepError(invalid);return;}
    if(files.length===1){
      if(files[0].type.startsWith("video/"))void handlePickVideo(files[0]);
      else handlePickImages(files);
      return;
    }
    setPostFlow(null);setVideoFile(null);setVideoUrl(null);setImageFiles([]);setCarouselFiles(files);
  }

  if(!room && storyMode)return <StoryComposer close={()=>{setStoryMode(false);window.history.replaceState(null,"","/upload");}}/>;
  if(carouselFiles.length>0 && !postFlow){
    return <CarouselUploadPreview files={carouselFiles} onChange={setCarouselFiles} onBack={()=>setCarouselFiles([])} onNext={ordered=>{
      if(ordered.length===1&&ordered[0].type.startsWith("video/")){void handlePickVideo(ordered[0]);return;}
      if(ordered.length===1){handlePickImages(ordered);return;}
      setCarouselFiles(ordered);
      setPostFlow({kind:"images",images:{files:ordered,order:ordered.map((_,i)=>i),coverIndex:0}});
    }}/>;
  }
  // ============================================================
  // 1) VIDEO PREVIEW
  // ============================================================

  if (
    videoFile &&
    videoUrl &&
    postFlow === null
  ) {
    return (
      <VideoTrimEditor
        file={videoFile}
        src={videoUrl}
        onBack={() => {
          if (videoUrl) {
            URL.revokeObjectURL(videoUrl);
          }

          setVideoUrl(null);
          setVideoFile(null);
        }}
        onNext={(clip) =>
          setPostFlow({
            kind: "video",
            clip,
          })
        }
      />
    );
  }

  // ============================================================
  // 2) IMAGE PREVIEWER
  // ============================================================

  if (
    imageFiles.length > 0 &&
    postFlow === null
  ) {
    return (
      <ImagePreviewer
        files={imageFiles}
        onBack={() => setImageFiles([])}
        onNext={(payload: ImagePreviewPayload) => {
          const images: ImageSelection = {
            files: payload.files,
            order: payload.order,
            coverIndex: payload.coverIndex,
          };

          setPostFlow({
            kind: "images",
            images,
          });
        }}
      />
    );
  }

  // ============================================================
  // 3) UPLOAD FLOW — VIDEO
  // ============================================================

  if (postFlow?.kind === "video") {
    return <UploadFlow communityName={room?.name}
      variant="video"
      clip={postFlow.clip}
      processing={processing}
      progress={progress}
      processingError={processingError}
      processingLabel={progressLabel}
      onCancel={() => setPostFlow(null)}
      onSubmit={async formValues => {
        const clip = postFlow.clip;
        await runUploadOnPage("video", async (controls) => {
          await uploadTrimmedVideo(clip, {
            title: formValues.description?.slice(0, 80) ?? "",
            description: formValues.description ?? "",
            audience: formValues.audience,
            tags: formValues.tags ?? [],
          }, {...controls,community});
        });
      }}
    />;
  }

  // Images remain on /upload while the full batch transfers and saves.
  if (postFlow?.kind === "images") {
    return <UploadFlow communityName={room?.name}
      variant="images"
      images={postFlow.images}
      onCancel={() => setPostFlow(null)}
      processing={processing}
      progress={progress}
      processingError={processingError}
      processingLabel={progressLabel}
      onSubmit={async formValues => {
        const files = [...postFlow.images.files];
        await runUploadOnPage(files.length>1?"carousel":"images", async (controls) => {
          const form={description:formValues.description,audience:formValues.audience,tags:formValues.tags??[]};
          if(files.length>1)await uploadCarousel(files,form,{...controls,community});
          else await uploadSingleImage(files[0],form,{...controls,community});
        });
      }}
    />;
  }

  // ============================================================
  // 4) PICKER UI
  // ============================================================

  return (
    <div className="relative isolate min-h-[calc(100vh-4rem)] lg:min-h-[calc(100vh-5rem)]">
      <header className="sticky top-0 z-10 flex items-center justify-center h-14 bg-black/80 backdrop-blur border-b border-white/10">
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute left-4 rounded-full p-2 hover:bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>

        <h1 className="text-lg font-semibold">
          Upload
        </h1>
      </header>

      <div className="mx-auto max-w-[680px] px-4 py-6">
        {room?<section className="mb-6 space-y-3 border-b border-white/15 pb-5">
          <h2 className="flex items-center gap-2 break-words font-bold"><CommunityAvatar room={room}/>Posting to {room.name}</h2>
          <p className="text-sm text-white/75">Public post. Videos may also appear in Reels.</p>
          {room.rules&&<details><summary className="cursor-pointer text-sm font-semibold">Community rules</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm text-white/75">{room.rules}</p></details>}
          {!!room.flairs.length&&<select aria-label="Post flair" value={flair} onChange={e=>setFlair(e.target.value)} className="w-full rounded-lg bg-zinc-900 p-3"><option value="">No flair</option>{room.flairs.map(label=><option key={label}>{label}</option>)}</select>}
        </section>:<div className="mb-6 grid grid-cols-2 gap-2 rounded-xl border border-white/10 p-1 text-sm font-semibold"><button className="rounded-lg bg-white/10 py-2.5" type="button">Post</button><button type="button" onClick={()=>setStoryMode(true)} className="rounded-lg py-2.5 hover:bg-white/10">Story</button></div>}
        <p className="text-center text-white/90 text-base mb-6">
          Select one photo or video, or choose multiple files to create a carousel.
        </p>

        <Card className="bg-[#101010] border-white/15 rounded-3xl px-4 sm:px-6 py-6 space-y-4">
          {!room&&<a href="/upload/import/x" className="flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-center text-sm font-semibold hover:bg-white/10">
            <span aria-hidden="true" className="shrink-0"><XIcon /></span>
            Import videos from X links
          </a>}
          <MediaDropzone
            kind="media"
            disabled={isPreparing || processing}
            onAccept={handleMediaSelection}
            onReject={setPrepError}
          />

          <p className="text-xs leading-relaxed text-white/50">
            Need to clip a video? Try{" "}
            <a href="https://online-video-cutter.com/" target="_blank" rel="noopener noreferrer"
              className="text-pink-400 underline underline-offset-2">123apps.com</a>.
          </p>

          <p className="flex gap-2 text-sm text-white/70 mt-2 px-1">
            Users who are verified get more views and interaction and earn more.

            <a href="/verify">
              <button
                className="underline underline-offset-4 font-medium"
                style={{ color: ACCENT }}
                type="button"
              >
                Get verified.
              </button>
            </a>
          </p>
        </Card>

        {prepError && (
          <p role="alert" className="mt-4 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">{prepError}</p>
        )}
      </div>

      {isPreparing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur grid place-items-center">
          <div className="rounded-2xl border border-white/15 bg-black/80 px-6 py-5 flex items-center gap-3 text-white">
            <Loader2 className="h-5 w-5 animate-spin" />

            <span>
              {prepTarget === "video"
                ? "Preparing your video…"
                : prepTarget === "images"
                ? "Preparing your images…"
                : "Preparing your file(s)…"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}


/**
 * Preflight: ensure the blob VIDEO URL is usable.
 *
 * Duration is deliberately ignored.
 *
 * This only verifies that the browser can load the
 * selected video successfully.
 */
async function ensureVideoUsable(
  url: string,
  {
    timeoutMs = 10000,
  }: {
    timeoutMs?: number;
  } = {}
): Promise<void> {
  const v = document.createElement("video");

  v.preload = "metadata";
  v.muted = true;
  v.playsInline = true;
  v.src = url;

  await new Promise<void>(
    (resolve, reject) => {
      const timeout = setTimeout(
        () => {
          reject(
            new Error(
              "metadata-timeout"
            )
          );
        },
        timeoutMs
      );

      v.addEventListener(
        "loadedmetadata",
        () => {
          clearTimeout(timeout);
          resolve();
        },
        { once: true }
      );

      v.addEventListener(
        "error",
        () => {
          clearTimeout(timeout);
          reject(
            new Error(
              "metadata-error"
            )
          );
        },
        { once: true }
      );
    }
  );

  await new Promise<void>((resolve) => {
    const done = () => resolve();

    v.addEventListener(
      "canplay",
      done,
      { once: true }
    );

    setTimeout(done, 150);
  });
}

