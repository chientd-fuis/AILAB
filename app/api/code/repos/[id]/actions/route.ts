import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { dispatchWorkflow, listRuns, listWorkflows } from "@/lib/github";
import { body, HttpError, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  const [workflows, runs] = await Promise.all([listWorkflows(r.fullName, r.defaultBranch), listRuns(r.fullName, 10)]);
  return { workflows, runs };
});

/** Chạy tay workflow có workflow_dispatch trên nhánh mặc định. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { user } = await requireStepUp({ owner: true });
  const r = await getRepoRow((await params).id);
  const b = await body(req);
  const wid = Number(b.workflowId);
  const wf = (await listWorkflows(r.fullName, r.defaultBranch)).find((w) => w.id === wid);
  if (!wf) throw new HttpError(404, "Không tìm thấy workflow");
  if (!wf.dispatchable) throw new HttpError(400, "Workflow này không có workflow_dispatch nên không chạy tay được");
  await dispatchWorkflow(r.fullName, wid, r.defaultBranch);
  await audit(user.id, "code.workflow_dispatched", { repo: r.fullName, workflow: wf.name });
  return { ok: true };
});
