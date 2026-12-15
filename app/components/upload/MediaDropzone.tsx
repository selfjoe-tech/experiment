"use client";

import { useRef, useState } from "react";
import { CloudUpload, Images } from "lucide-react";
import { FileUpload, FileUploadDropzone, FileUploadTrigger } from "@/components/ui/file-upload";

type Props = {
  kind: "media" | "bulk";
  disabled: boolean;
  maxVideoSize: number;
  onAccept: (files: File[]) => void;
  onReject: (message: string) => void;
};

export default function MediaDropzone({ kind, disabled, maxVideoSize, onAccept, onReject }: Props) {
  const bulk = kind === "bulk";
  const [emptySelection, setEmptySelection] = useState<File[]>([]);
  const rejected = useRef(false);
  const Icon = bulk ? Images : CloudUpload;

  return (
    <FileUpload
      label={bulk ? "Bulk photo upload" : "Photo or video upload"}
      accept={bulk ? "image/*" : "image/*,video/*"}
      multiple
      disabled={disabled}
      value={emptySelection}
      onFileReject={(_file, _message) => {
        // The Dice UI primitive reports rejected files synchronously before
        // onAccept. Reject the entire batch instead of silently losing files.
        rejected.current = true;
        queueMicrotask(() => { rejected.current = false; });
        setEmptySelection([]);
        onReject(bulk ? "Bulk upload accepts photos only." : "Choose image or video files only.");
      }}
      onAccept={(files) => {
        setEmptySelection([]);
        if (!rejected.current) onAccept(files);
      }}
      className="w-full"
    >
      <FileUploadDropzone
        aria-label={bulk ? "Drop photos here for bulk upload" : "Drop photos or a video here"}
        className="group min-h-[184px] cursor-pointer gap-3 rounded-2xl border border-dashed border-white/20 bg-[#0b0d10] px-4 py-6 text-center transition-colors hover:border-pink-400/60 hover:bg-pink-500/[.035] focus-visible:ring-2 focus-visible:ring-pink-500/60 data-[dragging]:border-pink-400 data-[dragging]:bg-pink-500/10 data-[invalid]:border-red-400 data-[disabled]:opacity-50"
      >
        <div className="grid h-12 w-12 place-items-center rounded-xl border border-white/10 bg-white/[.05] text-white/70 transition-colors group-data-[dragging]:border-pink-400/40 group-data-[dragging]:bg-pink-500/15 group-data-[dragging]:text-pink-300">
          <Icon size={24} strokeWidth={1.7} aria-hidden="true"/>
        </div>
        <div>
          <p className="text-sm font-semibold text-white sm:text-base">{bulk ? "Drag and drop your photos" : "Drag and drop photos and videos"}</p>
          <p className="mt-1 text-xs leading-5 text-white/50">{bulk ? "Up to 50 photos per bulk upload" : "Select up to 10 files. Multiple files create a carousel. Videos up to " + maxVideoSize + " MB each."}</p>
        </div>
        <FileUploadTrigger
          onKeyDown={(event) => event.stopPropagation()}
          className="rounded-lg border border-white/15 bg-white/[.06] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-pink-400/60 hover:bg-pink-500/10 focus-visible:outline-2 focus-visible:outline-pink-400"
        >
          Browse files
        </FileUploadTrigger>
        <span className="text-[11px] text-white/35">You can also click anywhere in this area.</span>
      </FileUploadDropzone>
    </FileUpload>
  );
}
