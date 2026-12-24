import { notFound, redirect } from "next/navigation";
import ContentView, { type Detail } from "@/components/creator/ContentView";
import { pageAuth } from "@/lib/auth/session";
import { contentDetail } from "@/lib/creator/detail";
import { listBusinesses, publicBusiness } from "@/lib/creator/business";
import { HttpError } from "@/lib/http";

// Lấy dữ liệu ngay trên server: trang gửi về đã có nội dung, không phải tải xong rồi mới gọi API.
export default async function ContentPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await pageAuth();
  const { id } = await params;
  let d;
  try {
    d = await contentDetail(user, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    if (e instanceof HttpError && e.status === 403) redirect("/creator");
    throw e;
  }
  // Date → chuỗi ISO, giống hệt dữ liệu API trả về cho phần client
  const initial = JSON.parse(JSON.stringify(d)) as Detail;
  // Chủ được chuyển bài sang business khác
  const businesses = user.role === "owner" ? (await listBusinesses()).map(publicBusiness) : null;
  return <ContentView id={id} initial={initial} me={user.name} businesses={businesses} />;
}
