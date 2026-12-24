// Múi giờ dùng để tính "hôm nay", "tháng này" và hiển thị giờ trên server.
export const TZ = process.env.APP_TIMEZONE || "Asia/Tokyo";

/** Độ lệch (ms) của múi giờ TZ so với UTC tại thời điểm `d`. */
export function tzOffsetMs(d = new Date(), tz = TZ) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(d)
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** "18/12 21:30" theo múi giờ của workspace (dùng trong tin Telegram). */
export const fmtVN = (d: Date, locale = "vi-VN") =>
  new Intl.DateTimeFormat(locale, { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
