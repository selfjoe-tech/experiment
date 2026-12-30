import { ExternalLink, Globe } from "lucide-react";
import { websiteUrl } from "@/lib/profileSocials";

export function WebsiteField({ value, onChange }: { value?: string; onChange?: (next: string) => void }) {
  return (
    <label className="block text-sm font-medium text-white">
      <span className="mb-2 flex items-center gap-2">
        <Globe size={16} aria-hidden="true" className="text-blue-300" />
        Website
      </span>
      <input
        name="website"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={2048}
        placeholder="https://example.com"
        className="w-full min-w-0 rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-sm font-normal text-white outline-none focus:border-blue-400"
        {...(onChange ? { value: value ?? "", onChange: (e) => onChange(e.target.value) } : { defaultValue: value ?? "" })}
      />
    </label>
  );
}

export function ProfileWebsite({ value }: { value: unknown }) {
  const url = websiteUrl(value);
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="ugc noopener noreferrer"
      title={url}
      className="inline-flex h-10 max-w-full items-center gap-2 rounded-full bg-blue-500/10 px-3 text-sm font-medium text-blue-300 hover:bg-blue-500/20 focus-visible:ring-2 focus-visible:ring-blue-400"
    >
      <Globe size={17} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{new URL(url).host}</span>
      <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
    </a>
  );
}
