"use client";

import { useMemo, useState, useTransition } from "react";
import { X, AlertCircle, BadgeCheck, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { profileProviders as PROVIDERS, type ProfileKey as ProviderKey } from "@/app/components/ProfileLinks";
import { WebsiteField } from "@/app/components/ProfileWebsite";
import { socialUrl, socials, websiteUrl } from "@/lib/profileSocials";
import type {ProfileLinks as LinkState} from "@/app/components/ProfileLinks";
import { updateProfileLinks } from "@/lib/actions/settingsLinks";

const SAVE_BTN = "bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full";

function pickActiveProviders(links: Partial<LinkState>): ProviderKey[] {
  return PROVIDERS.map(p=>p.key).filter((k) => (links[k] ?? "").trim().length > 0);
}

export default function VerifiedLinksEditor(props: {
  initialLinks?: Partial<LinkState> & { website?: string } | null;
}) {
  const { initialLinks } = props;

  const [website, setWebsite] = useState(initialLinks?.website ?? "");
  const [links, setLinks] = useState<LinkState>(() => {
    const base: any = {};
    for (const p of PROVIDERS) base[p.key] = "";
    if (initialLinks) {
      for (const [k, v] of Object.entries(initialLinks)) base[k] = String(v ?? "");
    }
    return base as LinkState;
  });

  const [activeProviders, setActiveProviders] = useState<ProviderKey[]>(
    () => pickActiveProviders(initialLinks ?? {})
  );

  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const toggleProvider = (key: ProviderKey) => {
    setSuccess(null);
    setError(null);
    setActiveProviders((prev) => {
      if (prev.includes(key)) {
        setLinks((old) => ({ ...old, [key]: "" }));
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleLinkChange = (key: ProviderKey, value: string) => {
    setSuccess(null);
    setError(null);
    setLinks((prev) => ({ ...prev, [key]: value }));
  };

  const clearLink = (key: ProviderKey) => {
    setSuccess(null);
    setError(null);
    setLinks((prev) => ({ ...prev, [key]: "" }));
  };

  const cleanedPayload = useMemo(() => {
    // send all keys, server will sanitize + drop empties
    const out: Record<string, string> = {};
    for (const p of PROVIDERS) out[p.key] = (links[p.key] ?? "").trim();
    return out;
  }, [links]);

  return (
    <section className="rounded-2xl bg-[#121212] border border-white/10 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,2.2fr)]">
        {/* Left copy */}
        <div>
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full border border-white/40 flex items-center justify-center text-sm">
              <Link2 size={16} aria-hidden="true" />
            </div>
            <h2 className="text-base sm:text-lg font-semibold">Profile links</h2>
          </div>

          <p className="mt-3 text-sm text-white/80">
            Add your website or choose a platform below to link a profile.
          </p>
          <p className="mt-3 text-xs text-white/60">
            Use a handle or profile URL for social networks. For Discord, paste your invite link.
          </p>
        </div>

        {/* Right side – icons + active link fields */}
        <div className="space-y-3">
          <WebsiteField value={website} onChange={(value) => {
            setWebsite(value);
            setError(null);
            setSuccess(null);
          }} />
          {["Social media","Creator platforms"].map((group,index)=><div key={group}>
            <h3 className="mb-2 text-xs font-semibold text-white/70">{group}</h3>
            <div className="flex flex-wrap gap-2">
            {PROVIDERS.filter(p=>socials.some(s=>s.key===p.key)===(index===0)).map((p) => {
              const active = activeProviders.includes(p.key);
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => toggleProvider(p.key)}
                  className={`h-11 w-11 rounded-full flex items-center justify-center text-[11px] font-semibold border transition 
                    ${
                      active
                        ? "bg-blue-500/20 border-blue-400 text-white"
                        : "bg-white/5 border-white/20 text-white/80 hover:bg-white/10"
                    }`}
                  title={p.label} aria-label={p.label} aria-pressed={active}
                >
                  {p.short}
                </button>
              );
            })}
          </div>

          </div>)}

          {/* Active link fields */}
          {activeProviders.length > 0 ? (
            <div className="space-y-2.5 max-h-[20rem] overflow-y-auto pr-1">
              {activeProviders.map((key) => {
                const provider = PROVIDERS.find((p) => p.key === key)!;
                const value = links[key] || "";
                return (
                  <div
                    key={key}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.02] border border-white/10 px-3 py-2.5"
                  >
                    <div className="shrink-0 h-8 w-8 rounded-full bg-black text-white flex items-center justify-center text-[10px] font-semibold">
                      {provider.short}
                    </div>

                    <div className="flex-1 min-w-0">
                      <label htmlFor={`link-${key}`} className="block text-xs text-white/70 mb-1">
                        {provider.label}
                      </label>
                      <div className="flex items-center gap-2">
                        <Input
                          id={`link-${key}`}
                          value={value}
                          onChange={(e) => handleLinkChange(key, e.target.value)}
                          placeholder={provider.placeholder}
                          className="h-9 text-xs bg-black/40 border-white/20"
                        />
                        {value.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => clearLink(key)}
                            className="p-1 rounded-full hover:bg-white/10 text-white/70"
                            aria-label={`Clear ${provider.label} link`}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-white/45">
              Select a platform above to add a social or creator link.
            </p>
          )}

          {/* Save */}
          <div className="pt-2 flex flex-col items-stretch sm:items-end gap-2">
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                setError(null);
                setSuccess(null);

                const url = websiteUrl(website);
                if (website.trim() && !url) {
                  setError("Enter a valid website address, such as example.com.");
                  return;
                }
                const invalid=socials.find(s=>cleanedPayload[s.key]&&!socialUrl(s.key,cleanedPayload[s.key]));
                if(invalid){setError("Check your "+invalid.label+" link.");return;}
                startTransition(async () => {
                  try {
                    await updateProfileLinks({ ...cleanedPayload, website: url });
                    setSuccess("Links saved!");
                  } catch (e: any) {
                    setError(e?.message ?? "Failed to save links.");
                  }
                });
              }}
              className={`${SAVE_BTN} w-full sm:w-56 h-10 inline-flex items-center justify-center gap-2`}
            >
              {pending && (
                <span className="h-4 w-4 border-2 border-black/40 border-t-black rounded-full animate-spin" />
              )}
              Save links
            </Button>

            {error && (
              <div className="flex items-start gap-2 text-xs text-red-300 max-w-xs">
                <AlertCircle className="h-3.5 w-3.5 mt-[2px]" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="flex items-start gap-2 text-xs text-emerald-300 max-w-xs">
                <BadgeCheck className="h-3.5 w-3.5 mt-[2px]" />
                <span>{success}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
