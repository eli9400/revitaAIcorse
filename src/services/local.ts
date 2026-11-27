type LocalVideo = {
  lesson: number;
  durationSeconds: number | null;
  thumbnail: string | null;
};
type LocalResource = { id: string; name: string; lesson: number | null };
export async function localCatalog() {
  const r = await fetch("/__course-local/catalog");
  if (!r.ok) return { videos: [], resources: [] };
  return (await r.json()) as {
    videos: LocalVideo[];
    resources: LocalResource[];
  };
}
export function localRows<T extends { id: string | number }>(
  table: string,
  base: T[] = [],
): T[] {
  const edits = JSON.parse(
    sessionStorage.getItem("revita.admin." + table) ?? "[]",
  ) as T[];
  return [
    ...base.filter(
      (row) => !edits.some((edit) => String(edit.id) === String(row.id)),
    ),
    ...edits,
  ];
}
