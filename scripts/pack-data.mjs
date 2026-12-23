// Static hosts can serve these unchanged. zstd is built into Node from
// 22.15. Older build tools use native gzip, with the same unpacked bytes.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';

export function writePack(dir, pathName, bytes) {
  const useZstd = !!zlib.zstdCompressSync;
  const data = useZstd ? zlib.zstdCompressSync(bytes, {
    params: { [zlib.constants.ZSTD_c_compressionLevel]: 17 },
  }) : zlib.gzipSync(bytes, {level: 9});
  const integrity = 'sha384-' + createHash('sha384').update(data).digest('base64');
  fs.writeFileSync(path.join(dir,pathName), data);
  return { file:pathName, integrity, codec:useZstd ? 'zstd' : 'gzip', bytes:bytes.length };
}
