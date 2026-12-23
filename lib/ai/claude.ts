import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getLimits } from "./budget";
import { routeFor, runViaWorker } from "./worker";
import { assertBudget, recordUsage } from "./budget";

let client: Anthropic | null = null;
function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Thiếu ANTHROPIC_API_KEY");
  return (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));
}

export type ChatMsg = { role: "user" | "assistant"; content: string };

/** AI_MOCK=1: không gọi Anthropic, trả lời giả (chỉ dùng để chạy thử/kiểm thử). */
export const aiMock = () => process.env.AI_MOCK === "1" && process.env.ALLOW_AI_MOCK !== "0" && !process.env.VERCEL;
const approxTokens = (s: string) => Math.max(1, Math.ceil(s.length / 4));
/** Giả lập chat repo: lượt đầu xin đọc file được nhắc tên, lượt sau sửa các file đó. */
function mockCodeChat(last: string) {
  const req = last.match(/<request>\n([\s\S]*?)\n<\/request>/)?.[1] ?? "";
  if (req.includes("CHỈ HỎI")) return "(Giả lập) Repo này là ứng dụng mẫu.\n\n```ts\nmain();\n```";
  const files = [...last.matchAll(/^<file path="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/file>$/gm)];
  const missing = [...last.matchAll(/^<missing path="([^"]+)"/gm)];
  if (!files.length && !missing.length) return `Mình cần xem file trước.\n\n<ailab_read>\n${(req.match(/[\w./-]+\.\w+/g) ?? ["README.md"]).join("\n")}\n</ailab_read>`;
  const bad = req.includes("SAI_ĐOẠN") && !last.includes("<loi_buoc_truoc>");
  return [
    "(Giả lập) Đã thêm một dòng vào mỗi file.",
    ...files.map(([, p, c]) => {
      const first = c.split("\n")[0];
      return `<ailab_edit path="${p}">\n<<<<<<< FIND\n${bad ? "đoạn này không có" : first}\n=======\n${first}\n// sửa bởi AILAB (giả lập)\n>>>>>>> END\n</ailab_edit>`;
    }),
    ...missing.map(([, p]) => `<ailab_file path="${p}">\n// file mới (giả lập)\n</ailab_file>`),
  ].join("\n\n");
}
function mockReply(system: string | undefined, last: string) {
  const first = last.split("\n").find((l) => l.trim()) ?? "";
  if ((system ?? "").includes("AILAB_CODE_CHAT")) return mockCodeChat(last);
  if ((system ?? "").includes("AILAB_CODE_EDIT")) {
    const m = last.match(/<current_file[^>]*>\n?([\s\S]*?)\n?<\/current_file>/);
    const cur = m ? m[1] : "";
    return `<summary>(Giả lập) Thêm một dòng chú thích cuối file.</summary>\n<ailab_file>\n${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}// sửa bởi AILAB (giả lập)\n</ailab_file>`;
  }
  if (/\bJSON\b/.test(system ?? "") || /\bJSON\b/.test(last)) {
    return JSON.stringify([{ text: "Hook 3 giây đầu không mở bằng câu hỏi", evidence: [] }, { text: "Lời đọc mỗi câu tối đa 12 chữ", evidence: [] }]);
  }
  return `## Hook\n(Giả lập) ${first.slice(0, 80)}\n\n## Kịch bản\n| Thời gian | Hình ảnh | Lời đọc |\n| --- | --- | --- |\n| 0–3s | Cận cảnh sản phẩm | Tết này, / **đừng** bỏ lỡ. |\n| 3–30s | Lướt 3 mẫu | Đặt trước / giảm 10%. |\n\n## Caption\nGiả lập caption.\n\n## Hashtag\n#ailab #test`;
}

type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
export type RichMsg = { role: "user" | "assistant"; content: string | Block[] };

/** Gọi Claude không stream. Kiểm tra ngân sách trước, ghi chi phí sau. */
export async function completeClaude(o: {
  userId: string;
  area: string;
  feature: string;
  model: string;
  system?: string;
  messages: RichMsg[];
  maxTokens?: number;
  /** "code": dùng giới hạn token riêng cho việc viết lại cả file. */
  cap?: "code";
}): Promise<{ text: string; inputTokens: number; outputTokens: number; costUsd: number; truncated?: boolean }> {
  if ((await routeFor(o.userId)) === "worker") {
    // Máy tại nhà dùng gói subscription: không tính tiền API, không áp ngân sách USD.
    const l = await getLimits();
    const cap = o.cap === "code" ? l.codeMaxTokens : l.maxTokensPerCall;
    return runViaWorker({ ...o, maxTokens: Math.min(o.maxTokens ?? cap, cap) });
  }
  const limits = await assertBudget(o.model);
  const capN = o.cap === "code" ? limits.codeMaxTokens : limits.maxTokensPerCall;
  const maxTokens = Math.min(o.maxTokens ?? capN, capN);
  let truncated = false;
  let text = "";
  let inputTokens = 0;
  let outputTokens = 0;
  if (aiMock()) {
    const last = o.messages.at(-1)!;
    const lastText = typeof last.content === "string" ? last.content : last.content.map((b) => (b.type === "text" ? b.text : "")).join("\n");
    text = mockReply(o.system, lastText);
    inputTokens = approxTokens((o.system ?? "") + lastText);
    outputTokens = approxTokens(text);
  } else {
    // Dùng stream rồi gom lại: SDK từ chối gọi không-stream khi max_tokens lớn.
    const r = await anthropic()
      .messages.stream({
        model: o.model,
        max_tokens: maxTokens,
        system: o.system ? [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }] : undefined,
        messages: o.messages as any,
      })
      .finalMessage();
    truncated = r.stop_reason === "max_tokens";
    text = r.content.map((b: any) => (b.type === "text" ? b.text : "")).join("");
    const u = r.usage as any;
    inputTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    outputTokens = u.output_tokens ?? 0;
  }
  const costUsd = await recordUsage({ userId: o.userId, area: o.area, feature: o.feature, model: o.model, inputTokens, outputTokens });
  return { text, inputTokens, outputTokens, costUsd, truncated };
}

type StreamOpts = {
  userId: string;
  area: string;
  feature: string;
  model: string;
  system?: string;
  messages: ChatMsg[];
  maxTokens?: number;
  /** Gọi khi xong, kèm toàn bộ câu trả lời và chi phí. */
  onDone?: (r: { text: string; inputTokens: number; outputTokens: number; costUsd: number }) => Promise<void>;
};

/**
 * Stream câu trả lời dạng text thuần. Kiểm tra ngân sách trước khi gọi,
 * ghi số token thật vào usage_logs sau khi xong.
 */
export async function streamClaude(o: StreamOpts): Promise<Response> {
  if ((await routeFor(o.userId)) === "worker") {
    // Máy tại nhà trả cả câu một lần (không stream từng chữ).
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          const l = await getLimits();
          const r = await runViaWorker({ ...o, maxTokens: Math.min(o.maxTokens ?? l.maxTokensPerCall, l.maxTokensPerCall) });
          controller.enqueue(enc.encode(r.text));
          await o.onDone?.(r);
        } catch (e) {
          controller.enqueue(enc.encode(`⚠️ ${e instanceof Error ? e.message : String(e)}`));
        } finally {
          controller.close();
        }
      },
    });
    return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const limits = await assertBudget(o.model);
  const maxTokens = Math.min(o.maxTokens ?? limits.maxTokensPerCall, limits.maxTokensPerCall);
  const enc = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      let inputTokens = 0;
      let outputTokens = 0;
      try {
        if (aiMock()) {
          text = mockReply(o.system, o.messages.at(-1)?.content ?? "");
          controller.enqueue(enc.encode(text));
          inputTokens = approxTokens(o.messages.map((m) => m.content).join("\n"));
          outputTokens = approxTokens(text);
          return;
        }
        const stream = await anthropic().messages.create({
          model: o.model,
          max_tokens: maxTokens,
          system: o.system ? [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }] : undefined,
          messages: o.messages.filter((m) => m.content.trim()),
          stream: true,
        });
        for await (const ev of stream) {
          if (ev.type === "message_start") {
            const u = ev.message.usage as any;
            inputTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
            outputTokens = u.output_tokens ?? 0;
          } else if (ev.type === "message_delta") {
            outputTokens = (ev.usage as any)?.output_tokens ?? outputTokens;
          } else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
            text += ev.delta.text;
            controller.enqueue(enc.encode(ev.delta.text));
          }
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        controller.enqueue(enc.encode(`\n\n⚠️ Lỗi Claude: ${msg}`));
      } finally {
        try {
          if (inputTokens || outputTokens) {
            const costUsd = await recordUsage({ userId: o.userId, area: o.area, feature: o.feature, model: o.model, inputTokens, outputTokens });
            await o.onDone?.({ text, inputTokens, outputTokens, costUsd });
          }
        } catch (e) {
          console.error("record usage failed", e);
        }
        controller.close();
      }
    },
  });

  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
