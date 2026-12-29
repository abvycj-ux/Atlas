const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

// Commit a complete file by renaming a sibling. Never truncate an older export
// or credential if the disk is full or the write is interrupted.
async function replaceFile(file, bytes) {
  const temp = path.join(path.dirname(file), "." + randomUUID() + ".part");
  const handle = await fs.open(temp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temp, file);
  } catch (e) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw e;
  }
}

async function imageBytes(response, limit = 7000000) {
  if (
    !response.body ||
    !response.headers.get("content-type")?.toLowerCase().startsWith("image/") ||
    Number(response.headers.get("content-length")) > limit
  ) {
    await response.body?.cancel().catch(() => {});
    throw Error("封面不可用或文件过大");
  }
  const reader = response.body.getReader();
  let length = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => {});
        throw Error("封面文件过大");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}
module.exports = { replaceFile, imageBytes };
