import {
  type AnyPgColumn,
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export type MemberPerms = {
  canSchedule?: boolean;
  canUseAi?: boolean;
  aiDailyQuota?: number; // lượt sửa bằng AI mỗi ngày
};

// ---------- Cài đặt chung: người dùng & bảo mật ----------
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role").$type<"owner" | "member">().notNull(),
  status: text("status").$type<"active" | "locked">().notNull().default("active"),
  passwordHash: text("password_hash"), // xem lib/password.ts
  totpSecretEnc: text("totp_secret_enc"),
  totpPendingEnc: text("totp_pending_enc"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  perms: jsonb("perms").$type<MemberPerms>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// Không còn dùng (đã chuyển sang mật khẩu). Giữ bảng để không xoá dữ liệu cũ.
export const passkeys = pgTable(
  "passkeys",
  {
    id: text("id").primaryKey(), // credential id (base64url)
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(), // base64url
    counter: integer("counter").notNull().default(0),
    transports: jsonb("transports").$type<string[]>(),
    deviceType: text("device_type"),
    backedUp: boolean("backed_up").notNull().default(false),
    name: text("name").notNull().default("Passkey"),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastUsedAt: ts("last_used_at"),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)]
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256(token)
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    mfa: boolean("mfa").notNull().default(false),
    stepUpAt: ts("step_up_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    deviceHash: text("device_hash"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)]
);

export const authChallenges = pgTable("auth_challenges", {
  id: text("id").primaryKey(),
  challenge: text("challenge").notNull(),
  purpose: text("purpose").notNull(),
  userId: uuid("user_id"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  expiresAt: ts("expires_at").notNull(),
});

export const recoveryCodes = pgTable("recovery_codes", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  usedAt: ts("used_at"),
});

export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  role: text("role").$type<"member">().notNull().default("member"),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  usedBy: uuid("used_by"),
  revokedAt: ts("revoked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id"),
    action: text("action").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    ip: text("ip"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)]
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: ts("window_start").notNull(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// ---------- Chi phí AI ----------
export const modelPrices = pgTable("model_prices", {
  model: text("model").primaryKey(),
  inputPerMTok: doublePrecision("input_per_mtok").notNull(),
  outputPerMTok: doublePrecision("output_per_mtok").notNull(),
  verified: boolean("verified").notNull().default(false),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const usageLogs = pgTable(
  "usage_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id"),
    area: text("area").notNull(), // chat | creator | code
    feature: text("feature").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("usage_created_idx").on(t.createdAt)]
);

// ---------- Chat ----------
export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("Cuộc chat mới"),
  model: text("model").notNull(),
  system: text("system"),
  // Business của cuộc chat: Claude trả lời theo prompt và tài liệu của business đó (null = chat chung)
  businessId: uuid("business_id").references((): AnyPgColumn => businesses.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const messages = pgTable(
  "messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: doublePrecision("cost_usd"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("messages_conv_idx").on(t.conversationId)]
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;

// =====================================================================
// GIAI ĐOẠN 2 – AI CREATOR
// =====================================================================

export type TemplateField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "select" | "number";
  options?: string[];
  required?: boolean;
  placeholder?: string;
};

export type Lesson = { id: string; text: string; evidence?: string[]; addedAt: string };
export type SkillExample = { contentId: string; title: string; text: string };

/** AI Skill: hướng dẫn + bài học + ví dụ, có phiên bản. slug "brand-voice" là giọng thương hiệu. */
export const aiSkills = pgTable("ai_skills", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  area: text("area").$type<"creator" | "code" | "shared">().notNull().default("creator"),
  description: text("description").notNull().default(""),
  instructions: text("instructions").notNull().default(""),
  lessons: jsonb("lessons").$type<Lesson[]>().notNull().default([]),
  examples: jsonb("examples").$type<SkillExample[]>().notNull().default([]),
  model: text("model"),
  version: integer("version").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const aiSkillVersions = pgTable(
  "ai_skill_versions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    skillId: uuid("skill_id").notNull().references(() => aiSkills.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    instructions: text("instructions").notNull(),
    lessons: jsonb("lessons").$type<Lesson[]>().notNull(),
    examples: jsonb("examples").$type<SkillExample[]>().notNull(),
    note: text("note"),
    createdBy: uuid("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("skill_versions_idx").on(t.skillId, t.version)]
);

export const skillLessons = pgTable("skill_lessons", {
  id: uuid("id").primaryKey().defaultRandom(),
  skillId: uuid("skill_id").notNull().references(() => aiSkills.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  evidence: jsonb("evidence").$type<string[]>().notNull().default([]),
  status: text("status").$type<"pending" | "accepted" | "rejected">().notNull().default("pending"),
  createdAt: ts("created_at").notNull().defaultNow(),
  decidedAt: ts("decided_at"),
});

/** Tài liệu tham chiếu của một business (câu chuyện, sản phẩm, playbook…). use = đưa vào lời gọi AI. */
export type BusinessDoc = { key: string; title: string; body: string; use: boolean };

/** Business: không gian riêng trong AI Creator (Tiệm Bơ Sầu, Minh Anh, ý tưởng mới…).
 *  systemPrompt thay cho "Giọng thương hiệu" chung khi AI viết bài cho business này. */
export const businesses = pgTable("businesses", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  color: text("color").notNull().default("#22e3ff"),
  systemPrompt: text("system_prompt").notNull().default(""),
  docs: jsonb("docs").$type<BusinessDoc[]>().notNull().default([]),
  isDefault: boolean("is_default").notNull().default(false),
  archived: boolean("archived").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export type Business = typeof businesses.$inferSelect;

export const creatorTemplates = pgTable("creator_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: text("kind").$type<"video_script" | "social_post">().notNull(),
  platform: text("platform").notNull(),
  description: text("description").notNull().default(""),
  fields: jsonb("fields").$type<TemplateField[]>().notNull().default([]),
  prompt: text("prompt").notNull(),
  model: text("model").notNull(),
  skillId: uuid("skill_id").references(() => aiSkills.id, { onDelete: "set null" }),
  skillVersion: integer("skill_version"), // null = luôn dùng bản mới nhất
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }), // null = dùng chung mọi business
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type ContentStatus = "pending" | "drafting" | "in_review" | "changes_requested" | "approved" | "scheduled" | "published";

export const contents = pgTable(
  "contents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    templateId: uuid("template_id").references(() => creatorTemplates.id, { onDelete: "set null" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    platform: text("platform").notNull(),
    status: text("status").$type<ContentStatus>().notNull().default("pending"),
    inputs: jsonb("inputs").$type<Record<string, string>>().notNull().default({}),
    brief: text("brief"),
    campaign: text("campaign"),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    currentVersionId: integer("current_version_id"),
    aiVersionId: integer("ai_version_id"), // bản AI gốc của bản gửi duyệt (để so với bản cuối)
    approvedVersionId: integer("approved_version_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("contents_status_idx").on(t.status), index("contents_business_idx").on(t.businessId)]
);

export const contentVersions = pgTable(
  "content_versions",
  {
    id: serial("id").primaryKey(),
    contentId: uuid("content_id").notNull().references(() => contents.id, { onDelete: "cascade" }),
    round: integer("round").notNull().default(1),
    variant: integer("variant").notNull().default(1),
    body: text("body").notNull(),
    source: text("source").$type<"ai" | "manual" | "ai_edit">().notNull(),
    parentId: integer("parent_id"),
    model: text("model"),
    skillId: uuid("skill_id"),
    skillVersion: integer("skill_version"),
    costUsd: doublePrecision("cost_usd"),
    createdBy: uuid("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("content_versions_idx").on(t.contentId)]
);

export const assets = pgTable("assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").references(() => contents.id, { onDelete: "set null" }),
  driveFileId: text("drive_file_id").notNull(),
  name: text("name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull().default(0),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  contentId: uuid("content_id").notNull().references(() => contents.id, { onDelete: "cascade" }),
  versionId: integer("version_id"),
  reviewerId: uuid("reviewer_id").references(() => users.id, { onDelete: "set null" }),
  decision: text("decision").$type<"approved" | "changes_requested">().notNull(),
  comment: text("comment"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const contentComments = pgTable("content_comments", {
  id: serial("id").primaryKey(),
  contentId: uuid("content_id").notNull().references(() => contents.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Tín hiệu học: bản AI gốc so với bản cuối được duyệt, kèm góp ý. */
export const editSignals = pgTable("edit_signals", {
  id: serial("id").primaryKey(),
  contentId: uuid("content_id").notNull().references(() => contents.id, { onDelete: "cascade" }),
  templateId: uuid("template_id"),
  skillId: uuid("skill_id"),
  skillVersion: integer("skill_version"),
  aiText: text("ai_text").notNull(),
  finalText: text("final_text").notNull(),
  feedback: text("feedback"),
  firstPass: boolean("first_pass").notNull().default(false), // duyệt ngay, không bị yêu cầu sửa
  usedForLessons: boolean("used_for_lessons").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* ===================== GĐ3: Code ===================== */

/** Repo GitHub đã thêm vào AILAB. Thông tin cache, làm mới khi mở trang repo. */
export const repos = pgTable("repos", {
  id: uuid("id").primaryKey().defaultRandom(),
  fullName: text("full_name").notNull().unique(), // owner/name
  defaultBranch: text("default_branch").notNull(),
  language: text("language"),
  private: boolean("private").notNull().default(true),
  protected: boolean("protected").notNull().default(false),
  htmlUrl: text("html_url").notNull(),
  pushedAt: ts("pushed_at"),
  vercelProjectId: text("vercel_project_id"),
  vercelProjectName: text("vercel_project_name"),
  addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Bản nháp sửa 1 file bằng AI (chưa commit). */
export const codeEdits = pgTable(
  "code_edits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    repoId: uuid("repo_id").notNull().references(() => repos.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    branch: text("branch").notNull(),
    baseSha: text("base_sha"), // sha blob lúc đọc; null = file mới
    original: text("original"), // null = file mới
    proposed: text("proposed").notNull(),
    instruction: text("instruction").notNull(),
    summary: text("summary"),
    model: text("model").notNull(),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    status: text("status").$type<"draft" | "committed" | "discarded">().notNull().default("draft"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("code_edits_repo_idx").on(t.repoId)]
);

/** Chat với Claude ở cấp repo: Claude tự đọc file cần thiết rồi đề xuất sửa nhiều file. */
export const codeChats = pgTable(
  "code_chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    repoId: uuid("repo_id").notNull().references(() => repos.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Cuộc chat mới"),
    model: text("model").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("code_chats_repo_idx").on(t.repoId)]
);

export const codeChatMessages = pgTable(
  "code_chat_messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    chatId: uuid("chat_id").notNull().references(() => codeChats.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    reads: jsonb("reads").$type<string[]>().notNull().default([]), // file cần nạp cho lượt này
    editIds: jsonb("edit_ids").$type<string[]>().notNull().default([]), // code_edits đã đề xuất
    note: text("note"), // lỗi gửi lại cho Claude ở bước sau
    done: boolean("done").notNull().default(true), // false = còn bước tiếp theo
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: doublePrecision("cost_usd"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("code_chat_messages_chat_idx").on(t.chatId)]
);

/** Commit do AILAB tạo (để xem lịch sử và hoàn tác). */
export const codeCommits = pgTable(
  "code_commits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    repoId: uuid("repo_id").notNull().references(() => repos.id, { onDelete: "cascade" }),
    editId: uuid("edit_id"),
    kind: text("kind").$type<"ai" | "undo">().notNull(),
    path: text("path").notNull(),
    branch: text("branch").notNull(),
    sha: text("sha").notNull(), // sha commit mới
    parentSha: text("parent_sha"), // commit trước đó trên nhánh
    blobShaAfter: text("blob_sha_after"), // null = file bị xoá
    created: boolean("created").notNull().default(false), // commit này tạo file mới
    message: text("message").notNull(),
    instruction: text("instruction"),
    undoOf: uuid("undo_of"),
    undoneBy: uuid("undone_by"),
    htmlUrl: text("html_url"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("code_commits_repo_idx").on(t.repoId)]
);

/* ===================== GĐ4: Đăng bài ===================== */

export type Platform = "facebook" | "tiktok";

/** Tài khoản nền tảng đã kết nối: mỗi Fanpage Facebook là 1 dòng; TikTok là 1 dòng. */
export const platformAccounts = pgTable(
  "platform_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    platform: text("platform").$type<Platform>().notNull(),
    externalId: text("external_id").notNull(), // page id / open_id
    name: text("name").notNull(),
    avatarUrl: text("avatar_url"),
    tokenEnc: text("token_enc"), // page token / access token (mã hoá)
    refreshEnc: text("refresh_enc"),
    expiresAt: ts("expires_at"),
    refreshExpiresAt: ts("refresh_expires_at"),
    active: boolean("active").notNull().default(true),
    status: text("status").$type<"ok" | "error">().notNull().default("ok"),
    lastError: text("last_error"),
    connectedBy: uuid("connected_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("platform_accounts_ext_idx").on(t.platform, t.externalId)]
);

export type PubStatus = "scheduled" | "publishing" | "published" | "due" | "sent" | "failed" | "canceled";

/**
 * Một lần đăng 1 content lên 1 tài khoản.
 * mode: auto = AILAB tự đăng (Facebook); inbox = gửi bản nháp vào TikTok; manual = nhắc đăng tay.
 * Trạng thái: scheduled → (publishing) → published | failed; manual: scheduled → due → published;
 * inbox: scheduled → sent (chờ bạn bấm đăng trong TikTok) → published.
 */
export const publications = pgTable(
  "publications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contentId: uuid("content_id").notNull().references(() => contents.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").references(() => platformAccounts.id, { onDelete: "set null" }),
    platform: text("platform").$type<Platform>().notNull(),
    mode: text("mode").$type<"auto" | "inbox" | "manual">().notNull(),
    status: text("status").$type<PubStatus>().notNull().default("scheduled"),
    scheduledAt: ts("scheduled_at").notNull(),
    nativeSchedule: boolean("native_schedule").notNull().default(false), // Facebook tự đăng đúng giờ
    caption: text("caption").notNull(),
    assetIds: jsonb("asset_ids").$type<string[]>().notNull().default([]),
    externalId: text("external_id"), // id bài trên Facebook / publish_id TikTok
    permalink: text("permalink"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    qstashId: text("qstash_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    publishedAt: ts("published_at"),
    publishedBy: uuid("published_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("publications_due_idx").on(t.status, t.scheduledAt), index("publications_content_idx").on(t.contentId)]
);

/* ===================== Máy chạy AI tại nhà ===================== */

/**
 * Việc AI chờ máy tại nhà (Claude Code + gói subscription) xử lý.
 * queued → running → done | failed; canceled khi người dùng đợi quá lâu.
 */
export const aiJobs = pgTable(
  "ai_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: text("status").$type<"queued" | "running" | "done" | "failed" | "canceled">().notNull().default("queued"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    area: text("area").notNull(),
    feature: text("feature").notNull(),
    model: text("model").notNull(),
    system: text("system"),
    prompt: text("prompt").notNull(),
    maxTokens: integer("max_tokens").notNull(),
    result: text("result"),
    error: text("error"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    durationMs: integer("duration_ms"),
    worker: text("worker"),
    createdAt: ts("created_at").notNull().defaultNow(),
    claimedAt: ts("claimed_at"),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("ai_jobs_status_idx").on(t.status, t.createdAt)]
);
