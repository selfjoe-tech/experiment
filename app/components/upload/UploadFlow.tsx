// app/components/upload/UploadFlow.tsx
"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import WhileYouWait from "./WhileYouWait";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ChevronLeft, X as XIcon, Search, Loader } from "lucide-react";
import type { AudienceType } from "@/lib/actions/media";
import { useState } from "react";
import {
  ensureTagAction,
  fetchInitialTagSuggestions,
  searchTagSuggestions,
} from "@/lib/actions/tags";
import { slugify, toTitleCase } from "@/lib/utils/text";

export type ClipSelection = {
  start: number;
  end: number;
  muted: boolean;
  file: File;
};

export type ImageSelection = {
  files: File[]; // ordered files
  order: number[]; // original indices in chosen order
  coverIndex: number; // index inside ordered array
  urls?: string[];
};

export type UploadFlowSubmitPayload = {
  audience: AudienceType;
  tags: string[];
  description: string;
  kind: "video" | "images";
  clip?: ClipSelection;
  images?: ImageSelection;
};

// app/components/upload/UploadFlow.tsx

type BaseHandlers = {
  communityName?:string;
  onCancel: () => void;
  onSubmit: (payload: UploadFlowSubmitPayload) => Promise<void>;

  // ✅ NEW: progress UI inputs (from parent)
  processing?: boolean;              // true while watermarking/uploading
  progress?: number;                 // 0..100
  processingError?: string | null;   // show any error
  processingLabel?: string;          // optional label
};


type Props =
  | ({ variant: "video"; clip: ClipSelection } & BaseHandlers)
  | ({ variant: "images"; images: ImageSelection } & BaseHandlers);

const ACCENT = "pink";

// Must match audience_type enum
const AUDIENCES: AudienceType[] = [
  "straight",
  "gay",
  "trans",
  "bisexual",
  "lesbian",
  "animated",
];

function ProcessingBar({
  label = "Processing…",
  progress = 0,
  error,
}: {
  label?: string;
  progress?: number;
  error?: string | null;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div className="rounded-2xl border border-white/15 bg-black/50 p-4 space-y-2">
      <div className="flex justify-between text-xs text-white/80">
        <span>{label}</span>
        <span>{pct}%</span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            background:
              "linear-gradient(90deg, rgb(236,72,153), rgb(251,191,36))",
          }}
        />
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}


function Stepper({ step, total = 3 }: { step: number; total?: number }) {
  const pct = (step - 1) / (total - 1);
  return (
    <div className="w-full">
      <div className="h-0.5 bg-white/15 rounded-full relative">
        <div
          className="h-0.5 rounded-full"
          style={{ width: `${pct * 100}%`, backgroundColor: ACCENT }}
        />
        <div
          className="absolute -top-[5px] h-3 w-3 rounded-full"
          style={{
            left: `calc(${pct * 100}% - 6px)`,
            backgroundColor: ACCENT,
          }}
        />
      </div>
    </div>
  );
}

export default function UploadFlow(props: Props) {
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [audience, setAudience] = React.useState<AudienceType>(AUDIENCES[0]);
  const [tags, setTags] = React.useState<string[]>([]);
  const [query, setQuery] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const busy = loading || !!props.processing;





  const [suggestions, setSuggestions] = React.useState<string[]>([]);
  const [recentTags, setRecentTags] = React.useState<string[]>([]);
  const [tagError, setTagError] = React.useState<string | null>(null);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [searching, setSearching] = React.useState(false);
  const selectedTagsRef = React.useRef<string[]>([]);
  const pendingTags = React.useRef(new Map<string, Promise<string | null>>());
  const savedTags = React.useRef(new Map<string, string>());
  const [failedTags, setFailedTags] = React.useState<Record<string, string>>({});
  const [checkingTags, setCheckingTags] = React.useState(false);
  const submittingRef = React.useRef(false);
  const [tagRevision, setTagRevision] = React.useState(0);

  React.useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    const q = query.trim();
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(async () => {
      try {
        const results = q ? await searchTagSuggestions(q, 50) : await fetchInitialTagSuggestions(50);
        if (!cancelled) setSuggestions(results);
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setSearchError("Could not load tags. Edit your search or try again.");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, q ? 300 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, step, tagRevision]);

  const filtered = React.useMemo(() => {
    const q = toTitleCase(query).toLowerCase();
    const unique = new Map<string, string>();
    for (const label of [...tags, ...recentTags, ...suggestions]) {
      if ((!q || label.toLowerCase().includes(q)) && !unique.has(slugify(label))) unique.set(slugify(label), label);
    }
    return Array.from(unique.values()).slice(0, 30);
  }, [query, suggestions, recentTags, tags]);

  // Keep the form responsive: selection is local and each tag save is
  // tracked independently. The final submit awaits only selected tags.
  const persistTag = (label: string): Promise<string | null> => {
    const slug = slugify(label);
    const saved = savedTags.current.get(slug);
    if (saved) return Promise.resolve(saved);
    const pending = pendingTags.current.get(slug);
    if (pending) return pending;

    setFailedTags(previous => {
      if (!Object.prototype.hasOwnProperty.call(previous, slug)) return previous;
      const next = { ...previous };
      delete next[slug];
      return next;
    });

    const task = (async () => {
      try {
        const result = await ensureTagAction({ label });
        if (!result.success) {
          setFailedTags(previous => ({ ...previous, [slug]: result.message }));
          return null;
        }
        const canonical = result.tag.label;
        savedTags.current.set(slug, canonical);
        setRecentTags(previous => [canonical, ...previous.filter(t => slugify(t) !== slug)].slice(0, 30));
        // Do not re-add a tag if the user removed it during the request.
        selectedTagsRef.current = selectedTagsRef.current.map(t => slugify(t) === slug ? canonical : t);
        setTags(selectedTagsRef.current);
        return canonical;
      } catch {
        setFailedTags(previous => ({ ...previous, [slug]: "Could not save the tag. Please try again." }));
        return null;
      } finally {
        pendingTags.current.delete(slug);
      }
    })();
    pendingTags.current.set(slug, task);
    return task;
  };

  const addTag = (raw: string) => {
    if (submittingRef.current || selectedTagsRef.current.length >= 10) return;
    const label = toTitleCase(raw);
    const slug = slugify(label);
    if (!label || !slug || raw.length > 80) {
      setTagError("Enter a valid tag of up to 80 characters.");
      return;
    }
    if (selectedTagsRef.current.some(t => slugify(t) === slug)) {
      setQuery("");
      return;
    }
    const next = [...selectedTagsRef.current, savedTags.current.get(slug) || label];
    selectedTagsRef.current = next;
    setTags(next);
    setQuery("");
    setTagError(null);
    void persistTag(label);
  };

  const removeTag = (t: string) => {
    if (submittingRef.current) return;
    const next = selectedTagsRef.current.filter(x => slugify(x) !== slugify(t));
    selectedTagsRef.current = next;
    setTags(next);
  };

  const selectedFailed = tags.filter(t => Object.prototype.hasOwnProperty.call(failedTags, slugify(t)));
  const canNextFromTags = tags.length >= 3 && tags.length <= 10;

  const submit = async () => {
    if (submittingRef.current || props.processing) return;
    const selected = [...selectedTagsRef.current];
    if (selected.length < 3 || selected.length > 10) {
      setStep(2);
      return;
    }
    submittingRef.current = true;
    setSubmitError(null);
    setLoading(true);
    setCheckingTags(true);

    try {
      // Reuse in-flight saves and retry earlier failures. Never publish media
      // referencing a tag that could not be saved to the catalogue.
      const resolved = await Promise.all(selected.map(persistTag));
      if (resolved.some(label => label === null)) {
        const failed = selected.filter((_label, index) => resolved[index] === null);
        setTagError("Could not save " + failed.join(", ") + ". Retry the tags or remove them before submitting.");
        setStep(2);
        return;
      }
      const finalTags = resolved as string[];
      setCheckingTags(false);
      if (props.variant === "video") {
        await props.onSubmit({ audience, tags: finalTags, description, kind: "video", clip: props.clip });
      } else {
        await props.onSubmit({ audience, tags: finalTags, description, kind: "images", images: props.images });
      }
    } catch (err) {
      console.error("UploadFlow submit error", err);
      setSubmitError(err instanceof Error ? err.message : "Something went wrong while uploading.");
    } finally {
      submittingRef.current = false;
      setCheckingTags(false);
      setLoading(false);
    }
  };

  const titleForStep =
    step === 1
      ? "Choose main audience"
      : step === 2
      ? "Add Tags"
      : "Description";

  return (
    <div className="mx-auto max-w-[880px] px-4 py-6 space-y-6 mb-20">
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">{props.communityName ? "Posting to "+props.communityName : "Upload Content"}</h1>
        <Stepper step={step} />
      </div>

      <div className="rounded-2xl bg-[#121212] border border-white/10">
        <div className="flex items-center gap-2 p-4 border-b border-white/10">
          <button
            onClick={() =>
              busy
                ? null
                : step === 1
                ? props.onCancel()
                : setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))
            }
            disabled={busy}
            className={`rounded-full p-2 hover:bg-white/10 ${busy ? "opacity-40 cursor-not-allowed" : ""}`}
            aria-label="Back"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <p className="font-semibold text-lg">{titleForStep}</p>
        </div>

        <div className="p-5 sm:p-6">
          {/* STEP 1 – audience */}
          {step === 1 && (
            <div className="space-y-6">
              <p className="text-sm text-white/80">
                Choose the main audience for this content:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-5">
                {AUDIENCES.map((a) => {
                  const active = a === audience;
                  const label =
                    a.charAt(0).toUpperCase() + a.slice(1).toLowerCase();
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAudience(a)}
                      className={`flex items-center justify-between rounded-full border px-4 py-2
                        ${
                          active
                            ? "border-white bg-white text-black"
                            : "border-white/25 hover:bg-white/10"
                        }`}
                    >
                      <span
                        className={`text-base ${
                          active ? "font-semibold" : ""
                        }`}
                      >
                        {label}
                      </span>
                      <span
                        className={`h-4 w-4 rounded-full border ${
                          active
                            ? "border-black bg-black/80"
                            : "border-white/40"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="pt-2">
                <Button
                  onClick={() => setStep(2)}
                  className="w-full sm:w-56 h-11 rounded-full text-black font-semibold"
                  style={{ backgroundColor: ACCENT }}
                >
                  Next
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2 – tags */}
          {step === 2 && (
            <div className="space-y-5">
              <p className="text-sm text-white/80">
                Select{" "}
                <span className="font-semibold">3 – 10</span> tags to describe
                your upload.
              </p>

              {/* Search + Add */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60">
                    <Search className="h-4 w-4" />
                  </span>
                  <Input
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setTagError(null); }}
                    maxLength={80}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addTag(query); } }}
                    placeholder="Type a tag…"
                    className="pl-9 bg-black/40 border-white/20"
                  />
                </div>
                <Button
                  onClick={() => { void addTag(query); }}
                  variant="secondary"
                  className="rounded-full"
                  disabled={!query.trim() || tags.length >= 10}
                >
                  Add New Tag
                </Button>
              </div>

              {tagError && <p role="alert" className="text-sm text-red-400">{tagError}</p>}
              {selectedFailed.length > 0 && <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-300" role="status">
                Could not save {selectedFailed.join(", ")} yet. <button type="button" className="underline" onClick={() => { for (const tag of selectedFailed) void persistTag(tag); }}>Retry</button> or continue and retry automatically on submit.
              </div>}

              {/* Selected tags */}
              {tags.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-2">
                    {tags.map((t) => (
                      <Badge
                        key={t}
                        className="rounded-full bg-transparent border border-[--badge] text-white"
                        style={{ ["--badge" as any]: ACCENT }}
                      >
                        <span className="mr-1.5">{t}</span>
                        <button
                          className="ml-1 -mr-1.5 rounded-full p-0.5 hover:bg-white/10"
                          onClick={() => removeTag(t)}
                          aria-label={`Remove ${t}`}
                        >
                          <XIcon className="h-3.5 w-3.5" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <Separator className="bg-white/10" />
                </>
              )}

              {/* Suggestions */}
              <div className="space-y-2">
                <div className="text-sm text-white/70">Suggestions</div>
                {searching && <p role="status" className="text-xs text-white/50">Searching tags…</p>}
                {searchError && <p role="alert" className="text-xs text-red-400">{searchError} <button type="button" onClick={() => setTagRevision(n => n + 1)} className="underline">Retry</button></p>}
                {!searching && !searchError && !filtered.length && <p className="text-xs text-white/50">No matching tags. You can add a new one above.</p>}
                <div className="max-h-40 flex flex-wrap gap-2 overflow-y-auto">
                  {filtered.map((t) => {
                    const active = tags.some(tag => slugify(tag) === slugify(t));
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={!active && tags.length >= 10}
                        onClick={() => { if (active) removeTag(t); else void addTag(t); }}
                        className={`px-3 py-1.5 rounded-full border text-sm transition-colors
                          ${
                            active
                              ? "bg-[--accent] text-white border-transparent"
                              : "border-[--accent] text-white/90 hover:bg-[--accent]/10"
                          }`}
                        style={{ ["--accent" as any]: ACCENT }}
                        aria-pressed={active}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nav */}
              <div className="flex justify-between pt-2">
                <Button
                  variant="ghost"
                  onClick={() => setStep(1)}
                  className="rounded-full"
                >
                  Back
                </Button>
                <Button
                  onClick={() => setStep(3)}
                  className="rounded-full text-black font-semibold"
                  style={{ backgroundColor: ACCENT }}
                  disabled={!canNextFromTags}
                >
                  Next
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3 – description */}
         {/* STEP 3 – description */}
{step === 3 && (
  <div className="space-y-5">
    <p className="text-sm text-white/80">
      <span className="font-semibold">
        Posts with clear descriptions (optional) with your username tend to perform better.
      </span>
    </p>

    <Textarea
      rows={6}
      value={description}
      onChange={(e) => setDescription(e.target.value)}
      placeholder="Write a short description…"
      className="bg-black/40 border-white/20"
      disabled={busy}
    />

    {/* ✅ NEW: show real progress here */}
    {props.processing && (
      <ProcessingBar
        label={props.processingLabel ?? "Processing video…"}
        progress={props.progress ?? 0}
        error={props.processingError ?? null}
      />
    )}

    {checkingTags && <p role="status" className="text-xs text-white/60">Finishing tag saves…</p>}
    {submitError && <p className="text-xs text-red-400">{submitError}</p>}

    <div className="flex justify-between pt-2">
      <Button
        variant="ghost"
        onClick={() => setStep(2)}
        className="rounded-full"
        disabled={busy}
      >
        Back
      </Button>

      <Button
        onClick={submit}
        className="w-30 sm:w-56 h-11 rounded-full text-black font-semibold"
        style={{ backgroundColor: ACCENT }}
        disabled={busy}
      >
        {busy ? <Loader className="animate-spin" /> : "Submit"}
      </Button>
    </div>
    {busy && <WhileYouWait />}
  </div>
)}

        </div>
      </div>
    </div>
  );
}












// // app/components/upload/UploadFlow.tsx
// "use client";

// import * as React from "react";
// import { Button } from "@/components/ui/button";
// import { Input } from "@/components/ui/input";
// import { Textarea } from "@/components/ui/textarea";
// import { Badge } from "@/components/ui/badge";
// import { Separator } from "@/components/ui/separator";
// import { ChevronLeft, X as XIcon, Search, Loader } from "lucide-react";
// import type { AudienceType } from "@/lib/actions/media";
// import { useState } from "react";

// export type ClipSelection = {
//   start: number;
//   end: number;
//   muted: boolean;
//   file: File;
// };

// export type ImageSelection = {
//   files: File[]; // ordered files
//   order: number[]; // original indices in chosen order
//   coverIndex: number; // index inside ordered array
//   urls?: string[];
// };

// export type UploadFlowSubmitPayload = {
//   audience: AudienceType;
//   tags: string[];
//   description: string;
//   kind: "video" | "images";
//   clip?: ClipSelection;
//   images?: ImageSelection;
// };

// type BaseHandlers = {
//   onCancel: () => void;
//   onSubmit: (payload: UploadFlowSubmitPayload) => boolean;
// };

// type Props =
//   | ({ variant: "video"; clip: ClipSelection } & BaseHandlers)
//   | ({ variant: "images"; images: ImageSelection } & BaseHandlers);

// const ACCENT = "pink";

// // Must match audience_type enum
// const AUDIENCES: AudienceType[] = [
//   "straight",
//   "gay",
//   "trans",
//   "bisexual",
//   "lesbian",
//   "animated",
// ];

// const SUGGESTED = [
//   "Trending", "POV"
// ];



// function Stepper({ step, total = 3 }: { step: number; total?: number }) {
//   const pct = (step - 1) / (total - 1);
//   return (
//     <div className="w-full">
//       <div className="h-0.5 bg-white/15 rounded-full relative">
//         <div
//           className="h-0.5 rounded-full"
//           style={{ width: `${pct * 100}%`, backgroundColor: ACCENT }}
//         />
//         <div
//           className="absolute -top-[5px] h-3 w-3 rounded-full"
//           style={{
//             left: `calc(${pct * 100}% - 6px)`,
//             backgroundColor: ACCENT,
//           }}
//         />
//       </div>
//     </div>
//   );
// }

// export default function UploadFlow(props: Props) {
//   const [step, setStep] = React.useState<1 | 2 | 3>(1);
//   const [audience, setAudience] = React.useState<AudienceType>(AUDIENCES[0]);
//   const [tags, setTags] = React.useState<string[]>([]);
//   const [query, setQuery] = React.useState("");
//   const [description, setDescription] = React.useState("");
//   const [loading, setLoading] = useState(false)

//   const filtered = React.useMemo(() => {
//     const q = query.trim().toLowerCase();
//     return SUGGESTED.filter((t) =>
//       t.toLowerCase().includes(q)
//     ).slice(0, 30);
//   }, [query]);

//   const addTag = (t: string) => {
//     const v = t.trim();
//     if (!v) return;
//     const cap = v[0].toUpperCase() + v.slice(1);
//     if (tags.includes(cap) || tags.length >= 10) return;
//     setTags((p) => [...p, cap]);
//     setQuery("");
//   };

//   const removeTag = (t: string) => setTags((p) => p.filter((x) => x !== t));

//   const canNextFromTags = tags.length >= 3 && tags.length <= 10;

//   const submit = () => {
    
//       setLoading(prev => !prev)
//       let load;
//       if (props.variant === "video") {
//             load = props.onSubmit({
//               audience,
//               tags,
//               description,
//               kind: "video",
//               clip: props.clip,
//             }).then(() => {setLoading(false)})
//           } else {
//             props.onSubmit({
//               audience,
//               tags,
//               description,
//               kind: "images",
//               images: props.images,
//             }).then(() => {setLoading(false)});

//           }
//     }
    


//   const titleForStep =
//     step === 1
//       ? "Choose main audience"
//       : step === 2
//       ? "Add Tags"
//       : "Description";

//   return (
//     <div className="mx-auto max-w-[880px] px-4 py-6 space-y-6 mb-20">
//       <div className="space-y-3">
//         <h1 className="text-2xl font-semibold">Upload Content</h1>
//         <Stepper step={step} />
//       </div>

//       <div className="rounded-2xl bg-[#121212] border border-white/10">
//         <div className="flex items-center gap-2 p-4 border-b border-white/10">
//           <button
//             onClick={() =>
//               step === 1
//                 ? props.onCancel()
//                 : setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))
//             }
//             className="rounded-full p-2 hover:bg-white/10"
//             aria-label="Back"
//           >
//             <ChevronLeft className="h-5 w-5" />
//           </button>
//           <p className="font-semibold text-lg">{titleForStep}</p>
//         </div>

//         <div className="p-5 sm:p-6">
//           {/* STEP 1 – audience */}
//           {step === 1 && (
//             <div className="space-y-6">
//               <p className="text-sm text-white/80">
//                 Choose the main audience for this content:
//               </p>
//               <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-5">
//                 {AUDIENCES.map((a) => {
//                   const active = a === audience;
//                   const label =
//                     a.charAt(0).toUpperCase() + a.slice(1).toLowerCase();
//                   return (
//                     <button
//                       key={a}
//                       type="button"
//                       onClick={() => setAudience(a)}
//                       className={`flex items-center justify-between rounded-full border px-4 py-2
//                         ${
//                           active
//                             ? "border-white bg-white text-black"
//                             : "border-white/25 hover:bg-white/10"
//                         }`}
//                     >
//                       <span
//                         className={`text-base ${
//                           active ? "font-semibold" : ""
//                         }`}
//                       >
//                         {label}
//                       </span>
//                       <span
//                         className={`h-4 w-4 rounded-full border ${
//                           active
//                             ? "border-black bg-black/80"
//                             : "border-white/40"
//                         }`}
//                       />
//                     </button>
//                   );
//                 })}
//               </div>
//               <div className="pt-2">
//                 <Button
//                   onClick={() => setStep(2)}
//                   className="w-full sm:w-56 h-11 rounded-full text-black font-semibold"
//                   style={{ backgroundColor: ACCENT }}
//                 >
//                   Next
//                 </Button>
//               </div>
//             </div>
//           )}

//           {/* STEP 2 – tags */}
//           {step === 2 && (
//             <div className="space-y-5">
//               <p className="text-sm text-white/80">
//                 Select{" "}
//                 <span className="font-semibold">3 – 10</span> tags to describe
//                 your upload.
//               </p>

//               {/* Search + Add */}
//               <div className="flex items-center gap-2">
//                 <div className="relative flex-1">
//                   <span className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60">
//                     <Search className="h-4 w-4" />
//                   </span>
//                   <Input
//                     value={query}
//                     onChange={(e) => setQuery(e.target.value)}
//                     placeholder="Type a tag…"
//                     className="pl-9 bg-black/40 border-white/20"
//                   />
//                 </div>
//                 <Button
//                   onClick={() => addTag(query)}
//                   variant="secondary"
//                   className="rounded-full"
//                   disabled={!query.trim() || tags.length >= 10}
//                 >
//                   Add tag
//                 </Button>
//               </div>

//               {/* Selected tags */}
//               {tags.length > 0 && (
//                 <>
//                   <div className="flex flex-wrap gap-2">
//                     {tags.map((t) => (
//                       <Badge
//                         key={t}
//                         className="rounded-full bg-transparent border border-[--badge] text-white"
//                         style={{ ["--badge" as any]: ACCENT }}
//                       >
//                         <span className="mr-1.5">{t}</span>
//                         <button
//                           className="ml-1 -mr-1.5 rounded-full p-0.5 hover:bg-white/10"
//                           onClick={() => removeTag(t)}
//                           aria-label={`Remove ${t}`}
//                         >
//                           <XIcon className="h-3.5 w-3.5" />
//                         </button>
//                       </Badge>
//                     ))}
//                   </div>
//                   <Separator className="bg-white/10" />
//                 </>
//               )}

//               {/* Suggestions */}
//               <div className="space-y-2">
//                 <div className="text-sm text-white/70">Suggestions</div>
//                 <div className="max-h-40 flex flex-wrap gap-2 overflow-y-auto">
//                   {filtered.map((t) => {
//                     const active = tags.includes(t);
//                     return (
//                       <button
//                         key={t}
//                         type="button"
//                         onClick={() => (active ? removeTag(t) : addTag(t))}
//                         className={`px-3 py-1.5 rounded-full border text-sm transition-colors
//                           ${
//                             active
//                               ? "bg-[--accent] text-white border-transparent"
//                               : "border-[--accent] text-white/90 hover:bg-[--accent]/10"
//                           }`}
//                         style={{ ["--accent" as any]: ACCENT }}
//                         aria-pressed={active}
//                       >
//                         {t}
//                       </button>
//                     );
//                   })}
//                 </div>
//               </div>

//               {/* Nav */}
//               <div className="flex justify-between pt-2">
//                 <Button
//                   variant="ghost"
//                   onClick={() => setStep(1)}
//                   className="rounded-full"
//                 >
//                   Back
//                 </Button>
//                 <Button
//                   onClick={() => setStep(3)}
//                   className="rounded-full text-black font-semibold"
//                   style={{ backgroundColor: ACCENT }}
//                   disabled={!canNextFromTags}
//                 >
//                   Next
//                 </Button>
//               </div>
//             </div>
//           )}

//           {/* STEP 3 – description */}
//           {step === 3 && (
//             <div className="space-y-5">
//               <p className="text-sm text-white/80">
//                 <span className="font-semibold">
//                   Posts with clear descriptions tend to perform better.
//                 </span>
//               </p>

//               <Textarea
//                 rows={6}
//                 value={description}
//                 onChange={(e) => setDescription(e.target.value)}
//                 placeholder="Write a short description…"
//                 className="bg-black/40 border-white/20"
//               />

//               <div className="flex justify-between pt-2">
//                 <Button
//                   variant="ghost"
//                   onClick={() => setStep(2)}
//                   className="rounded-full"
//                 >
//                   Back
//                 </Button>
//                 <Button
//                   onClick={submit}
//                   className="w-30 sm:w-56 h-11 rounded-full text-black font-semibold"
//                   style={{ backgroundColor: ACCENT }}
//                 >
//                   {loading ?  <Loader /> : "Submit" }
//                 </Button>
//               </div>
//             </div>
//           )}
//         </div>
//       </div>
//     </div>
//   );
// }
