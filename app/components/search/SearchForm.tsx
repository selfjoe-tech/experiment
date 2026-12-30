"use client";
import { Search, ArrowRight } from "lucide-react";
export function searchHref(value: string) {
  return "/search?q=" + encodeURIComponent(value.trim().slice(0, 90));
}
export function recordSearch(value: string) {
  const q = value.trim().slice(0, 90);
  if (q.length < 2) return;
  void fetch("/api/search-demand", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q }),
    credentials: "omit",
    referrerPolicy: "origin",
    keepalive: true,
  }).catch(() => {});
}
export function submitSearch(value: string) {
  if (value.trim().length < 2) return;
  recordSearch(value);
  window.location.assign(searchHref(value));
}
export default function SearchForm({ value = "" }: { value?: string }) {
  return (
    <form
      action="/search"
      method="get"
      role="search"
      onSubmit={(e) =>
        recordSearch(String(new FormData(e.currentTarget).get("q") || ""))
      }
      className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/[.06] p-2 pl-4 focus-within:border-blue-400"
    >
      <Search aria-hidden size={20} className="shrink-0 text-white/55" />
      <input
        key={value}
        name="q"
        type="search"
        required
        minLength={2}
        maxLength={90}
        defaultValue={value}
        aria-label="Search videos and topics"
        placeholder="Search videos and topics"
        className="min-w-0 flex-1 bg-transparent py-2 text-base text-white outline-none"
      />
      <button
        type="submit"
        aria-label="Search"
        className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-3 font-semibold text-white hover:bg-blue-500"
      >
        <span className="hidden sm:inline">Search</span>
        <ArrowRight size={19} />
      </button>
    </form>
  );
}
