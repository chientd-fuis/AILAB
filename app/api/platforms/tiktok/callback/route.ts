import { finishOAuth } from "@/lib/publish/oauth";
export const GET = (req: Request) => finishOAuth("tiktok", req);
