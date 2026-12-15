
"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import MediaDropzone from "@/app/components/upload/MediaDropzone";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { X, Loader2 } from "lucide-react";

import VideoTrimEditor from "@/app/components/upload/VideoTrimEditor";
import UploadFlow, {
  type ClipSelection,
  type ImageSelection,
} from "@/app/components/upload/UploadFlow";
import ImagePreviewer, {
  type ImagePreviewPayload,
} from "@/app/components/upload/ImagePreviewer";
import BulkImageSummary from "@/app/components/upload/BulkImageSummary";

import {
  uploadTrimmedVideo,
  uploadSingleImage,
  uploadImagesBatch,
} from "@/lib/client/mediaUploads";




const ACCENT = "pink";

const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024;
const MAX_VIDEO_SIZE_MB = 100;

type PostFlow =
  | { kind: "video"; clip: ClipSelection }
  | { kind: "images"; images: ImageSelection }
  | null;

export default function UploadPage() {
  const router = useRouter();
  const sp = useSearchParams();

  // Only accept same-site destinations, never external post-upload redirects.
  const requestedRedirect = sp.get("redirect");
  const redirect =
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
    kind: "video" | "images",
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

    const subject = kind === "video" ? "video" : "images";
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

  const [bulkFiles, setBulkFiles] =
    useState<File[]>([]);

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
  setBulkFiles([]);
  setVideoFile(null);
  setVideoUrl(null);
  setPrepError(null);

  if (f.size > MAX_VIDEO_SIZE_BYTES) {
    setPrepError(
      `Videos larger than ${MAX_VIDEO_SIZE_MB} MB aren't allowed. Please choose a video that is ${MAX_VIDEO_SIZE_MB} MB or smaller.`
    );

    return;
  }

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
  setBulkFiles([]);
  setPrepError(null);

  setImageFiles(picked);
}

  function handleMediaSelection(files: File[]) {
    if (!files.length || preparingVideoRef.current || activeUploadRef.current) return;
    setPrepError(null);
    const videos = files.filter(file => file.type.startsWith("video/"));
    const images = files.filter(file => file.type.startsWith("image/"));
    if (videos.length + images.length !== files.length) {
      setPrepError("Choose image or video files only.");
      return;
    }
    if (videos.length && (videos.length !== 1 || images.length)) {
      setPrepError("Choose one video at a time, or select photos separately.");
      return;
    }
    if (videos.length) void handlePickVideo(videos[0]);
    else handlePickImages(images);
  }

  function handleBulkSelection(files: File[]) {
    if (!files.length || preparingVideoRef.current || activeUploadRef.current) return;
    if (files.some(file => !file.type.startsWith("image/"))) {
      setPrepError("Bulk upload accepts photos only.");
      return;
    }
    if (files.length > 50) {
      setPrepError("Choose no more than 50 photos per bulk upload.");
      return;
    }
    setPrepError(null);
    setPostFlow(null);
    setImageFiles([]);
    setVideoFile(null);
    setVideoUrl(null);
    activeUploadRef.current = true;
    setBulkFiles(files);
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
    return <UploadFlow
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
          }, controls);
        });
      }}
    />;
  }

  // Images remain on /upload while the full batch transfers and saves.
  if (postFlow?.kind === "images") {
    return <UploadFlow
      variant="images"
      images={postFlow.images}
      onCancel={() => setPostFlow(null)}
      processing={processing}
      progress={progress}
      processingError={processingError}
      processingLabel={progressLabel}
      onSubmit={async formValues => {
        const files = [...postFlow.images.files];
        await runUploadOnPage("images", async (controls) => {
          const { successes, failures } = await uploadImagesBatch(files, {
            description: formValues.description,
            audience: formValues.audience,
            tags: formValues.tags ?? [],
          }, controls);
          if (failures.length > 0) {
            throw new Error(
              `${failures.length} image(s) failed; ${successes.length} uploaded. Re-select only failed files to avoid duplicates.`
            );
          }
        });
      }}
    />;
  }

  // ============================================================
  // 3C) BULK IMAGE SUMMARY
  // ============================================================

  if (bulkFiles.length > 0) {
    return (
      <BulkImageSummary
        files={bulkFiles}
        onBack={() => {
          activeUploadRef.current = false;
          setBulkFiles([]);
        }}
        onFinished={() => { activeUploadRef.current = false; }}
        uploadFn={uploadImageToSupabase}
      />
    );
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
        <p className="text-center text-white/90 text-base mb-6">
          Add photos or a video to create a post.
        </p>

        <Card className="bg-[#101010] border-white/15 rounded-3xl px-4 sm:px-6 py-6 space-y-4">
          <MediaDropzone
            kind="media"
            disabled={isPreparing || processing}
            maxVideoSize={MAX_VIDEO_SIZE_MB}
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

        <div className="my-6 flex items-center gap-4">
          <Separator className="flex-1 bg-white/10" />

          <span className="text-white/80 text-sm">
            OR
          </span>

          <Separator className="flex-1 bg-white/10" />
        </div>

        <Card className="bg-[#101010] border-white/15 rounded-3xl px-4 sm:px-6 py-6 space-y-4">
          <p className="text-sm text-white/85 leading-relaxed">
            <span className="font-semibold">
              Bulk upload up to 50 images.
            </span>
          </p>

          <MediaDropzone
            kind="bulk"
            disabled={isPreparing || processing}
            maxVideoSize={MAX_VIDEO_SIZE_MB}
            onAccept={handleBulkSelection}
            onReject={setPrepError}
          />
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


async function uploadImageToSupabase(
  file: File,
  onProgress: (p: number) => void,
) {
  const row = await uploadSingleImage(file, {
    audience: "straight",
    description: "",
    title: file.name,
  }, { onUploadProgress: onProgress });
  return row.storage_path ?? "";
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

