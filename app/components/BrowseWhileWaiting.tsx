import { ArrowUpRight } from "lucide-react";

export default function BrowseWhileWaiting() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
      <div className="text-left">
        <p className="text-sm font-medium text-white">While you wait</p>
        <p className="text-xs text-white/60">Keep this tab open for your download.</p>
      </div>
      <a href="/" target="_blank" rel="noopener noreferrer" data-skip-ad-break="true"
        aria-label="Browse more on Home in a new tab"
        className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-4 text-sm font-semibold text-black hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        Browse more <ArrowUpRight size={16} aria-hidden="true"/>
      </a>
    </div>
  );
}
