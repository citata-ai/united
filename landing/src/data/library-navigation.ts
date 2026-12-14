export interface LibraryArticleLink {
  id: string;
  data: {
    visible: boolean;
    cluster: string;
    headline: string;
    published: string;
  };
}

/** Keep each published topic connected in both directions as new drafts go live. */
export function relatedLibraryArticles<T extends LibraryArticleLink>(
  entries: readonly T[],
  id: string,
): T[] {
  const current = entries.find((entry) => entry.id === id && entry.data.visible);
  if (!current) return [];
  const topic = entries
    .filter((entry) => entry.data.visible && entry.data.cluster === current.data.cluster)
    .sort((a, b) => a.id.localeCompare(b.id));
  const index = topic.findIndex((entry) => entry.id === id);
  const latest = [...topic].sort(
    (a, b) => b.data.published.localeCompare(a.data.published) || a.id.localeCompare(b.id),
  )[0];
  return [
    topic[(index + topic.length - 1) % topic.length],
    topic[(index + 1) % topic.length],
    latest,
  ].filter((entry, i, all) => entry.id !== id && all.findIndex((x) => x.id === entry.id) === i);
}
