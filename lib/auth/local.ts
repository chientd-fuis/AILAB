import "server-only";
import { appUrl } from "../http";

/**
 * Chạy thử trên máy: đăng nhập thẳng vào tài khoản chủ, không cần mật khẩu/2FA.
 * Chỉ bật khi LOCAL_NO_PASSKEY=1, APP_URL là http://localhost (hoặc 127.0.0.1) và không chạy trên Vercel.
 */
export const localNoPasskey = () =>
  process.env.LOCAL_NO_PASSKEY === "1" &&
  !process.env.VERCEL &&
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(appUrl());
