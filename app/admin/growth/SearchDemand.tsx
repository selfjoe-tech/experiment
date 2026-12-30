import { getCatalog, readDemand } from "@/lib/seo/search";
export default async function SearchDemand() {
  try {
    const [rows, { byId }] = await Promise.all([readDemand(), getCatalog()]);
    return (
      <section className="rounded-xl border border-white/15 p-4">
        <h2 className="font-semibold">Search demand · last 30 days</h2>
        <p className="my-2 text-sm text-white/65">
          Submitted video searches grouped by public topics. A miss means no
          exact video matched. Counts are searches, not unique visitors.
        </p>
        {!rows.length ? (
          <p>No searches recorded yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Topic</th>
                <th className="text-right">Searches</th>
                <th className="text-right">Misses</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 30).map((r) => {
                const label = [
                  byId.get(r.first_id)?.label,
                  byId.get(r.second_id)?.label,
                ]
                  .filter(Boolean)
                  .join(" + ");
                return (
                  <tr
                    key={r.first_id + "-" + r.second_id}
                    className="border-t border-white/10"
                  >
                    <td className="break-words py-2">
                      {label || "Other searches"}
                    </td>
                    <td className="text-right tabular-nums">{r.searches}</td>
                    <td className="text-right tabular-nums text-amber-300">
                      {r.misses}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    );
  } catch {
    return <p>Search totals temporarily unavailable.</p>;
  }
}
