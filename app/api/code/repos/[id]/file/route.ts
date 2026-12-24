import { requireAuth } from "@/lib/auth/session";
import { langOf } from "@/lib/code/ai";
import { cleanPath, getRepoRow } from "@/lib/code/repo";
import { readFile } from "@/lib/github";
import { HttpError, route } from "@/lib/http";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  const path = cleanPath(new URL(req.url).searchParams.get("path"));
  const f = await readFile(r.fullName, path, r.defaultBranch);
  if (!f) throw new HttpError(404, "File không tồn tại trên nhánh {branch}", "not_found", { branch: r.defaultBranch });
  return { path, branch: r.defaultBranch, language: langOf(path), ...f };
});
