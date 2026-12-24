// Bản tiếng Anh, chia theo khu vực. Khoá là chữ tiếng Việt nguyên văn trong code.
import account from "./account";
import code from "./code";
import common from "./common";
import core from "./core";
import creator from "./creator";

export const EN: Record<string, string> = {
  ...common,
  ...core,
  ...account,
  ...creator,
  ...code,
};
