import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** PUBLISH_MOCK=1: giả lập Facebook + TikTok để chạy thử, không gọi mạng. Tự tắt trên Vercel. */
export const publishMock = () => process.env.PUBLISH_MOCK === "1" && !process.env.VERCEL;

export type FbPost = { id: string; pageId: string; kind: "feed" | "photo" | "video"; message: string; media: string[]; scheduledAt: number | null; createdAt: number; deleted: boolean };
export type TtUpload = { publishId: string; openId: string; size: number; status: string; createdAt: number };
type State = { fb: FbPost[]; tt: TtUpload[] };

const FILE = () => path.resolve(process.env.PUBLISH_MOCK_DIR || ".data/publish-mock", "state.json");
export function load(): State {
  const f = FILE();
  if (!existsSync(f)) return { fb: [], tt: [] };
  return JSON.parse(readFileSync(f, "utf8"));
}
export function save(s: State) {
  mkdirSync(path.dirname(FILE()), { recursive: true });
  writeFileSync(FILE(), JSON.stringify(s));
}
export const mockId = (p: string) => `${p}_${randomBytes(6).toString("hex")}`;
export const MOCK_PAGES = [
  { id: "1000001", name: "AILAB Shop", picture: null },
  { id: "1000002", name: "Chiến Studio", picture: null },
];
