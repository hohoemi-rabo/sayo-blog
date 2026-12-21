/**
 * 保存する公開日時を決める (DB に触れない純粋関数)。
 *
 * 公開日時が空の公開記事は、記事ページに「初回掲載」が出ず、新しい順の並びで先頭に残り続ける
 * (Postgres の降順は NULL が先)。そのため空欄のまま公開したら保存した時刻を入れる。
 * 公開日時があった公開中の記事で欄だけ消されたときは、元の日時を残す (古い記事が新着に出ないように)。
 */
export function resolvePublishedAt(input: {
  isPublished: boolean
  /** 画面の公開日時。空欄なら null */
  publishedAt: string | null
  /** 保存前の記事。新規作成なら null */
  current?: { is_published: boolean; published_at: string | null } | null
  now?: Date
}): string | null {
  const { isPublished, publishedAt, current, now = new Date() } = input
  if (publishedAt) return publishedAt
  if (!isPublished) return null
  if (current?.is_published && current.published_at) return current.published_at
  return now.toISOString()
}
