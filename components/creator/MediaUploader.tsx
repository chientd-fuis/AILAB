"use client";
import { useRef, useState } from "react";
import { api, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";
import type { T } from "@/lib/i18n";

export type Asset = { id: string; name: string; mimeType: string; size: number; url: string };

const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm";

/** Upload 2 bước: xin phiên upload → PUT file thẳng lên Drive (có % tiến trình) → báo server lưu. */
function putWithProgress(url: string, file: File, onProgress: (p: number) => void, t: T): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new Error(t("Phản hồi upload không hợp lệ"))); }
      } else reject(new Error(t("Upload lỗi ({status})", { status: xhr.status })));
    };
    xhr.onerror = () => reject(new Error(t("Mất kết nối khi upload")));
    xhr.send(file);
  });
}

export default function MediaUploader({ assets, onChange, contentId, disabled }: { assets: Asset[]; onChange: (a: Asset[]) => void; contentId?: string; disabled?: boolean }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [err, setErr] = useState("");

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setErr("");
    const added: Asset[] = [];
    for (const f of Array.from(files)) {
      const key = `${f.name}-${f.size}`;
      try {
        setProgress((p) => ({ ...p, [key]: 0 }));
        const { uploadUrl } = await api("/api/creator/uploads", { method: "POST", json: { name: f.name, mimeType: f.type, size: f.size } });
        const file = await putWithProgress(uploadUrl, f, (pct) => setProgress((p) => ({ ...p, [key]: pct })), t);
        const { asset } = await api("/api/creator/assets", { method: "POST", json: { driveFileId: file.id, contentId } });
        added.push(asset);
      } catch (e) {
        setErr(`${f.name}: ${errMsg(e)}`);
      } finally {
        setProgress((p) => { const n = { ...p }; delete n[key]; return n; });
      }
    }
    if (added.length) onChange([...assets, ...added]);
    if (input.current) input.current.value = "";
  }

  async function remove(a: Asset) {
    if (!confirm(t("Xoá {name}? File trên Google Drive cũng bị xoá.", { name: a.name }))) return;
    try {
      await api(`/api/creator/assets?id=${a.id}`, { method: "DELETE" });
      onChange(assets.filter((x) => x.id !== a.id));
    } catch (e) { setErr(errMsg(e)); }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="media-grid">
        {assets.map((a) => (
          <div key={a.id} className="media-tile">
            {a.mimeType.startsWith("image/")
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={a.url} alt={a.name} loading="lazy" />
              : <video src={a.url} preload="metadata" muted aria-label={a.name} />}
            <span className="media-name" title={a.name}>{a.mimeType.startsWith("video/") ? "VIDEO · " : ""}{a.name}</span>
            {!disabled && <button type="button" className="media-x" aria-label={t("Xoá {name}", { name: a.name })} onClick={() => remove(a)}>×</button>}
          </div>
        ))}
        {Object.entries(progress).map(([k, p]) => (
          <div key={k} className="media-tile uploading"><span className="mono">{p}%</span><div className="bar" style={{ width: "70%" }}><div style={{ width: `${p}%` }} /></div></div>
        ))}
        {!disabled && (
          <button type="button" className="media-tile add" onClick={() => input.current?.click()}>
            <span style={{ fontSize: 22 }}>+</span><span style={{ fontSize: 12 }}>{t("Ảnh / video")}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => upload(e.target.files)} aria-label={t("Chọn ảnh hoặc video")} />
      <span className="muted" style={{ fontSize: 12 }}>{t("Lưu vào Google Drive của chủ workspace. Ảnh ≤ 25 MB, video ≤ 1 GB.")}</span>
      {err && <div className="error">{err}</div>}
    </div>
  );
}
