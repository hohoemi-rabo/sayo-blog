---
paths:
  - "src/app/(admin)/**"
  - "src/components/admin/**"
  - "src/app/(auth)/**"
  - "src/lib/supabase-browser.ts"
---

# Admin Panel Rules

## Architecture

- Admin routes: `/admin/*` (protected by middleware)
- Auth: `/admin/login/` with cookie-based session
- Layout: Sidebar + Header (一部ページは chromeless 化、後述)
- Supabase client: `supabase-browser.ts` (browser-side singleton)

## Key Components

- `Sidebar.tsx` - Navigation sidebar (Main nav + AI Management section)
- `Header.tsx` - Header with logout button
- `ImageUploader.tsx` - Supabase Storage image upload
- `MediaPickerDialog.tsx` - Media library picker with React Portal
- `editor/RichTextEditor.tsx` - Tiptap rich text editor (dynamic import, SSR-safe)

## AI Management Pages

- `/admin/ai/knowledge` — ナレッジデータ管理 (CRUD + Gemini 一括生成)
- `/admin/ai/tags` — プロンプトタグ管理 (CRUD + AI 一括生成)
- `/admin/ai/analytics` — 利用統計ダッシュボード (統計カード, 日別グラフ, TOP10, 制限管理)

### AI Admin Pattern
- Server Actions (`actions.ts`) for data fetching / mutations
- `_components/` directory for page-specific components
- `createAdminClient()` for DB access
- Cookie-based auth check (`admin_auth`) for API routes

## Instagram Integration Pages (Phase 3)

- `/admin/instagram/posts` — IG 下書き管理 (セクション選択式生成 + CRUD)

> **Ticket 40 で削除**: `sources` / `imports` / `imports/upload` (Cowork CSV 取り込みフロー) は廃止。情報窓口フォーム (下記) に置き換え。

## ギャラリー管理 (画像ギャラリー)

- `/admin/gallery` — ギャラリー管理 (force-dynamic, `?filter=all|visible|hidden|featured`)
  - 役割は公開ギャラリー `/gallery` の**「見せ方」だけ**を整えること。**アップロード/差し替え/削除はしない** (アップロードは記事エディタ、ファイル削除は `/admin/media` の責務)
  - 全 `post_images` (非公開記事の画像も含む, バッジで状態表示) をグリッド表示
  - カード操作は **表示 ON/OFF (`is_visible`)** と **ピン留め (`is_featured`)** の 2 つだけ。`GalleryAdminCard` が `useTransition` で楽観的更新し、失敗時はロールバック
  - mutation (`toggleImageVisibility` / `toggleImageFeatured`) は `assertAdminAuth()` で保護し、`/admin/gallery` と `/gallery` を revalidate
  - データ取得は `actions.ts` ('use server')。画像は記事保存時に `syncPostImages` で自動同期されるので、この画面で「追加」する操作は無い
  - `.claude/rules/database.md` の post_images / `get_gallery_images` も参照

## 情報窓口フォーム — 依頼管理 (Phase 4)

- `/admin/inquiries` — 依頼管理 (force-dynamic, `?tab=mini|long` 切替 + 件数バッジ)
  - ミニ記事 (mini_inquiries) / ロング記事 (long_inquiries) を別タブで一覧表示
  - ミニ (Ticket 41): フィルタ + 詳細ダイアログ (内部メモ編集 / ステータス操作 / 削除) + AI 記事化 (`/admin/inquiries/[id]/generate`)
  - ロング (Ticket 42): フィルタ + 詳細ダイアログ (依頼情報 + **希望プラン (desired_plan)** + **案件管理 = 7段階ステータス / 取材日 (scheduled_at) / 金額 (fee_amount) / 既存記事との紐付け Select + 「新規記事を作成」導線**) + 内部メモ + 削除
    - **希望プラン (`desired_plan`) と 金額 (`fee_amount`) は役割が別**: 前者は依頼者が公開 LP で選んだ希望 (standard 1万円 / deep 3万円 / undecided 未定。**monitor 500円 は 2026-11-01 にいったん取り下げ** = LP・フォーム・Zod から外し、過去データ表示用に型・`LONG_PLAN_LABELS`・DB の CHECK には残している)、後者は紗代さんが後から入れる**確定金額**。プランのラベルは `src/lib/inquiries.ts` の `LONG_PLAN_LABELS` (LP の `LONG_PLAN_OPTIONS` と必ず対応させる)
    - 公開フォームは **取材記事 LP `/request/interview`** (内部コード名は `long` のまま。旧 `/request/long` は 301)
  - `?open={id}` で該当依頼の詳細ダイアログを自動オープン (メール通知リンク用、mini/long 両方)
  - Sidebar「依頼管理」に未処理 (pending) 件数の赤バッジ = mini.pending + long.pending 合算 (admin layout が getInquiryCounts で注入)
  - データ取得は `actions.ts` ('use server')、同期ヘルパー (parseInquiryTab / InquiryCounts / InquiryMutationResult) は `filters.ts` に分離
  - ラベル/表示ヘルパーは `src/lib/inquiries.ts` に集約 (Server/Client 両用)

### ロング記事の紐付け・自動公開連動 (Ticket 42)

ロング記事は AI 生成せず、紗代さんが現地取材して書く。依頼レコード (`long_inquiries`) と post を後から紐付ける運用:

- **新規作成導線**: 詳細ダイアログの「新規記事を作成」→ `/admin/posts/new?from_inquiry=long&id={inquiryId}` で取材バナー表示 + 保存時に依頼レコードへ自動紐付け + `posts.article_type='long'` がセットされる (PostForm の `inquiryLink` → `createPost(data, { linkInquiry })`)
- **既存記事の紐付け**: 詳細ダイアログの Select で `getLinkablePosts()` (article_type IN ('free','long') かつ他依頼に未紐付け) から選んで紐付け。free → long に自動フリップ、mini 記事は紐付け不可
- **自動公開連動**: 紐付いた post の `is_published` が false→true になると、`updatePost` 内で対応する `long_inquiries.status='published'` に自動更新 (依頼を新規作成経路で公開状態で保存した場合も同じ)

### 記事の種類 (article_type) の決まり方 — 2026-10-31

紗代さんの要望「自由記事 / 投稿記事 / 取材記事を分けて管理したい」への対応。以前は投稿記事 (mini) になる道が「フォームの依頼を AI で記事化」の 1 本だけで、AI を使わずに書く記事や電話・DM で来た依頼は自由記事に入るしかなかった。
- **新しい記事は 投稿記事 / 取材記事 / 自由記事 の 3 択** (既定は投稿記事)。定数は `src/lib/article-types.ts` (`ARTICLE_TYPE_CHOICES` / 表示名 / 説明 / 一覧タブ)
  - ⚠️ 経緯: 2026-10-31 に一度「自由記事は新しく作らない (2 択)」にしたが、同日に紗代さんから「自由記事も必要」と言われて 3 択に戻した
  - 記事編集画面 (新規・編集) のサイドバーに「記事の種類」ラジオ。チラシ・メモから作成 (`/admin/posts/craft`) も画面で種類を選ぶ → API (`isArticleType` で検証) → `craft-article-generator` が保存
  - AI の文体お手本 (`craft-example-selector`) は **2026-10-31 より前に作られた自由記事だけ** (`STYLE_EXAMPLE_CUTOFF`)。クラフト (AI) で自由記事を作れるようになったので、AI の文章がお手本に混ざらないよう作成日で切っている。本人の新しい記事もお手本にしたくなったら「AI 生成か」を記録する列を足して置き換える
- **記事一覧のタブ**: すべて (既定, `?type` 無し) / 投稿記事 / 取材記事 / 自由記事
- **依頼と紐付いた記事は種類を固定** (`getPostInquiryLink` が mini/long 両方の `generated_post_id` を探す → 画面は固定表示 + 「依頼を開く」、`updatePost` もサーバー側で拒否)
- **投稿記事の依頼にも「自分で書く」** (詳細ダイアログ, status=pending のとき): `/admin/posts/new?from_inquiry=mini&id=` → 保存時に依頼へ紐付け (`generated_post_id` + status='published' = AI 記事化と同じ扱い) + `source_urls` に依頼の SNS URL を控える。取材記事の「新規記事を作成」と同じ `createPost(data, { linkInquiry })` 経路。種類は依頼に合わせてサーバー側で決める (画面の値は信用しない)。記事が紐付き済みの依頼では紐付けしない
- About ページ (公開) の「3 つの記事のかたち」の自由記事はそのままで正しい (3 択に戻したため)

### ミニ記事の画像・依頼の寿命モデル (Ticket 41 — 重要)

画像 (`inquiry-images/mini/{依頼ID}/`) は **依頼 (mini_inquiries) の持ち物**。記事 (posts) は URL を参照するだけ。
いただいた画像を不用意に失わないため、削除は 2 段階:

- **記事 (post) を削除** (`deletePost`) → 画像は**残す**。FK で `generated_post_id` が NULL になり、
  紐づく依頼を **status='pending' に戻す** (再生成可能に)。自由記事のサムネ (`thumbnails`) を消さない既存方針とも一貫。
- **依頼を削除** (`deleteMiniInquiry`) → 行を削除 + `inquiry-images/mini/{id}/` を list→remove で掃除 (確認ダイアログ付き)。

> 補足: 生成記事を削除すると依頼は pending に戻る。`generated_post_id` が後から入ると published 扱い。

## Article Edit / Preview (Ticket 37)

- `/admin/posts/[id]` — 記事編集 (PostForm: タイトル / 本文 / 抜粋 / 検索結果に出す説明文 (`meta_description`, 空なら抜粋を使う。120 字超で注意色) + サイドバーに公開設定 / イベント情報 / AI要約 / サムネ / カテゴリ / ハッシュタグ / IG セクション)
  - `SummarySection` で本文から3段階要約 (さくっと/ほどよく/じっくり) を「AIで生成」(一括) / レベル別「再生成」 + textarea 手直し + 文字数カウンター。値は PostForm に lift し createPost/updatePost で保存。生成は `generateAISummaries` / `generateAISingleSummary` (assertAdminAuth 保護)。既存記事の一括生成は `npm run backfill:summaries` (冪等)
- `/admin/posts/[id]/preview` — 下書きプレビュー (chromeless layout)
  - `is_published` フィルターを無視するので下書きでも公開記事と同じ見た目で確認できる
  - middleware で auth 必須、ヘッダー `x-pathname` を読み取って admin/layout.tsx が Sidebar + Header をスキップ
  - PostForm の「プレビュー」ボタンはこの URL に飛ぶ (公開 URL 直叩きでは下書きが 404 になるため)
  - `EventInfoSection` で is_event チェック + 開催日 + 時刻 + 会場 + 住所 + 料金 + URL を編集可能

### 公開日時が空のまま公開したとき (2026-12-21)
- `createPost` / `updatePost` が `src/lib/published-at.ts::resolvePublishedAt` (テストあり) で決める: 空欄で公開 → 保存した時刻 / 公開中の記事で欄だけ消した → 元の日時を残す / 下書き → 空のまま
- 経緯: 「焼肉 かじまや」が公開日時なしで公開され、「初回掲載」が出ず、新しい順で先頭に残る状態だった (Postgres の降順は NULL が先)

### 公開済み記事の slug を変えるとき (2026-12-26)
- 管理画面でスラッグは編集できるが、**旧 URL の転送は自動では作られない** (記事ページは slug で引くので旧 URL は 404 になる)。変えるときは `next.config.ts` の redirects に `/:category/旧slug` → `/カテゴリ/新slug` を 1 行足す (カテゴリを問わない形にすると旧カテゴリの URL からも 1 回で着く)
- 転送と slug の変更は**近いタイミングで出す** (どちらが先でも、すき間は旧 URL が 404)。変更後は本番で旧 URL が 308 になることを確認 + Search Console の URL 検査で新 URL の登録をリクエスト
- 実績: カフェ三連蔵 `cafe-sanzenkura` → `cafe-sanrengura` (紗代さん依頼。他記事の本文に旧 URL へのリンクは無し。登録リクエスト済み)
- 何度も起きるようなら、slug の履歴テーブルを持って記事ページで旧 slug を引く形に

### 本文エディタの「タグを表示」(2026-11-14)
- ツールバー右の「タグを表示」で切り替え (普段は出さない)。ON のとき、行ごとのタグ (h1〜h3 / p / ul / ol / 引用 / box / 画像 / hr) を本文の左の余白に出す = `globals.css` の `.show-block-tags` (CSS の `::after`。`::before` は Placeholder が使うので避けた。`li > p` は出さない)
- 同時に `BlockTagBar.tsx` (カーソル位置の帯) を出す: 「ボックス › 本文 (p)」のように入れ子も表示 + 本文 / h2 / h3 / h1 の切り替え + 「ボックス / 引用 / 箇条書きから出す」。上の行のタグを引き継いでしまったときに直すため
- Tiptap v3 の `useEditor` は入力のたびに再描画しないので、カーソル位置は `useEditorState` で追う (ツールバーの既存ボタンの色が古いままになることがあるのはこのため。未修正)

### 本文エディタの「HTML で編集」(2026-11-19, 紗代さんの要望)
- ツールバー右の「HTML で編集」で、本文の HTML を直接書き換える欄 (`HtmlSourceEditor.tsx`) に切り替わる = WordPress のコードエディター。紗代さんはタグが分かるので、上の行のタグを引きずって直せないときに自分で直すため
- 欄の文字は 1 ブロック 1 行に整形して出す (`src/lib/editor-html.ts::formatEditorHtml` + テスト)。書き換えは手が止まって 0.4 秒後 (と「画面表示に戻る」を押したとき) に `editor.commands.setContent(..., { emitUpdate: true })` で Tiptap に読ませ、**Tiptap がそろえた HTML を保存する** (欄の生の文字は保存しない)。欄の文字は書き換えないので、打っている途中で崩れない
- 使えるタグは `EDITOR_ALLOWED_TAGS` (h1〜h3 / p / ul・ol・li / blockquote / hr / br / strong・b / em・i / s・del / u / a / code / pre / figure・img・figcaption / `div[data-type="box"]`)。それ以外を書くと欄の下に注意を出す (画面に戻すとタグが消えるか p になる。文字は残る)。拡張を足したらこの一覧も足す
- HTML 欄の間は書式ボタン・「タグを表示」・元に戻すを隠す (隠れた画面表示に効いてしまうため)。画面表示 (`EditorContent`) は消さずに `hidden` で隠す
- ついでに直した: `tailwind.config.ts` の `font-mono` が未定義の `var(--font-geist-mono)` を含んでいて宣言ごと無効 = 管理画面の `font-mono` (カテゴリ・ハッシュタグ一覧、IG 編集、AI Knowledge) が全部明朝になっていた

### 関連記事の手動選択 (Ticket 45)
- 記事編集サイドバーの「関連記事」カード (`RelatedPostsSection.tsx`)。タイトル検索 → 最大 3 件 / ↑↓ で並べ替え / × で外す。何も選ばなければ全部自動
- 検索候補の並び (`searchRelatedPostOptions` → `rankRelatedOptions`): 公開ページに出る記事 → **編集中のカテゴリと同じ** → 共通ハッシュタグが多い → 新しい、の順で 20 件。カテゴリ・ハッシュタグは**保存前の画面の値**を使う (変えると候補も並び直す)。文字を入れたらタイトルの部分一致で絞る (並びは同じ)
- 下書き・終了イベントも選べる (候補の最後に回る) がバッジ (「下書き」「終了」) + 「公開ページには出ない」注記を出す (公開側が表示時に外して自動で埋める)
- 保存は `PostFormData.related_post_ids` → `createPost` / `updatePost` が delete → insert。**`related_post_ids` を渡さない呼び出し (AI 生成など) は既存の選択に触れない**
- 記事の保存・削除時に、その記事を手動で選んでいる記事のページも revalidate する (`revalidatePagesPickingPost`。削除では CASCADE で行が消える前に呼ぶ)
- `posts/actions.ts` の `deletePost` / `getPost` / `getPosts` / `getPostTypeCounts` にも `assertAdminAuth()` を付けた (2026-10-31。Server Action は外から直接呼べるため。以前は無かった)
- 検索欄は記事フォームの中にあるので Enter で記事が保存されないよう preventDefault している

### Instagram Admin Pattern
- `'use server'` ファイルは async 関数しか export できないため、同期ヘルパー
  (例: `parseIgPostStatus`) は別ファイル `filters.ts` に分離する
- 認証は `src/lib/admin-auth.ts` の `requireAdminAuth()` (API ルート用 /
  NextResponse 返却) または `assertAdminAuth()` (Server Action 用 / throw) で統一
- mutation は `withRetry()` で Cloudflare 502/503/504 を指数バックオフ自動リトライ
- エラーメッセージは `friendlyDbError()` で HTML レスポンスを「サーバー一時エラー」に整形

## Known Issues

### Tiptap Editor in React 18 StrictMode
**Issue**: Duplicate extension warning
**Solution**: Module-level singleton cache for extensions:
```typescript
const extensionsCache = new Map<string, Extension[]>()
function getExtensions(placeholder: string) {
  if (!extensionsCache.has(placeholder)) {
    extensionsCache.set(placeholder, createBaseExtensions(placeholder))
  }
  return extensionsCache.get(placeholder)!
}
```

### Tiptap BubbleMenu Z-Index
**Issue**: BubbleMenu behind sidebar, cut off at edges
**Solution**: Custom bubble menu using React Portal + Floating UI:
- Portal renders to `document.body` (escapes stacking context)
- `z-index: 9999` above sidebar (z-40)
- Floating UI `shift` + `flip` for viewport awareness

### Dialog Infinite Loop (React Portal Pattern)
**Issue**: MediaPickerDialog rapidly opens/closes in loop
**Solution**: Use `useRef` to prevent duplicate fetches:
```typescript
const hasFetched = useRef(false)
// Reset ref when dialog closes
useEffect(() => { if (!open) hasFetched.current = false }, [open])
```

### Media Usage Check & Safe Image Deletion
- **Post edit page (ImageUploader)**: Only clears URL, does NOT delete from Storage
- **Media management page**: Checks usage before deletion
  - `checkMediaUsage()` checks both `thumbnail_url` AND `content` (記事本文内の画像)
  - Returns `MediaUsageResult` with `details[]` containing per-post usage types
  - Dialog shows each affected post with usage type labels: (サムネイル) / (記事本文)
  - Single delete: shows up to 5 affected posts with usage details
  - Bulk delete: merges usage across all selected files, shows combined details

### Custom Checkbox
Wrap in `<label>` element to make visual checkbox clickable:
```typescript
<label htmlFor={id} className="cursor-pointer">
  <input id={id} type="checkbox" className="sr-only" />
  <div className="checkbox-visual">...</div>
</label>
```

**Layout pattern** — チェックボックスの横に見出しラベル + その下に説明文を
置く場合、`items-start` で並べると ✅ が一行目の上に寄ってズレるので、
チェックボックスとラベルを `items-center` の flex 行で並べ、説明文は
別の段に分離して `pl-7`（checkbox 16px + gap 12px ≈ 28px）で
ラベル開始位置と揃える:

```tsx
<div className="flex items-center gap-3">
  <Checkbox id="x" checked={...} onCheckedChange={...} />
  <label htmlFor="x" className="cursor-pointer text-sm font-medium">
    メインラベル
  </label>
</div>
<p className="mt-2 pl-7 text-xs text-text-secondary">
  補足説明文...
</p>
```

Applied in `AutoGenerateSettings.tsx`.

### Chromeless Admin Pages (Sidebar / Header をスキップ)

`/admin/posts/[id]/preview` のように、admin auth は必要だが Sidebar / Header
を表示したくないページがある場合のパターン:

1. `src/middleware.ts` が `/admin/*` 全リクエストに `x-pathname` ヘッダーを注入
2. `src/app/(admin)/admin/layout.tsx` で `headers()` から `x-pathname` を読み取り、
   `CHROMELESS_PATTERNS` 配列に一致したら `<ToastProvider>{children}</ToastProvider>` のみ返す
3. それ以外は通常通り Sidebar + Header + main で囲む

```tsx
const CHROMELESS_PATTERNS = [/^\/admin\/posts\/[^/]+\/preview(\/|$)/]

export default async function AdminLayout({ children }) {
  const h = await headers()
  const pathname = h.get('x-pathname') ?? ''
  const isChromeless = CHROMELESS_PATTERNS.some((re) => re.test(pathname))
  if (isChromeless) return <ToastProvider>{children}</ToastProvider>
  return /* Sidebar + Header layout */
}
```

新しい chromeless ページを追加する場合は `CHROMELESS_PATTERNS` に regex を追加するだけ。

### Dialog Overflow Pattern (tall content)
Long dialogs (多数のフィールド、画像ピッカー付き編集等) must use a 3-section
flex column layout so action buttons stay visible:

```tsx
<DialogContent className="flex max-h-[90vh] w-[95vw] max-w-2xl flex-col p-0">
  <DialogHeader className="border-b border-border-decorative px-6 py-4">
    ...
  </DialogHeader>
  <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
    {/* form fields */}
  </div>
  <DialogFooter className="border-t border-border-decorative px-6 py-4">
    {/* cancel / save buttons — always visible */}
  </DialogFooter>
</DialogContent>
```

Applied in `IgPostEditDialog.tsx`, `GenerateDialog.tsx`.
