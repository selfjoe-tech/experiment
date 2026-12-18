export const policies = { terms:"Terms", privacy:"Privacy", cookies:"Cookies", copyright:"Copyright" };

export default function PolicyLinks({ current }: {current?:keyof typeof policies}) {
  return <nav aria-label="Site policies" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-white/60">
    {Object.entries(policies).map(([key,label],i)=><span key={key} className="inline-flex items-center gap-2">
      {i>0 && <span aria-hidden="true">·</span>}
      <a data-skip-ad-break="true" href={"/"+key} aria-current={current===key?"page":undefined}
        className="hover:text-white hover:underline aria-[current=page]:text-white">{label}</a>
    </span>)}
    <span className="basis-full">© {new Date().getFullYear()} Goongram</span>
  </nav>;
}
