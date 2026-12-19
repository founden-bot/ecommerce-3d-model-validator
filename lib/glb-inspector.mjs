import { readFileSync } from "node:fs";

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"

function parsePngDimensions(buf) {
  if (buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function parseJpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = buf.readUInt16BE(offset + 2);
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

function parseWebpDimensions(buf) {
  if (buf.length < 30) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

function detectImageDimensions(buf, mimeType) {
  if (mimeType === "image/png") return parsePngDimensions(buf);
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return parseJpegDimensions(buf);
  if (mimeType === "image/webp") return parseWebpDimensions(buf);
  return parsePngDimensions(buf) || parseJpegDimensions(buf) || parseWebpDimensions(buf);
}

export function inspectGlbBuffer(buffer) {
  if (buffer.length < 20) throw new Error("File is too small to be a valid GLB 2.0 file.");
  const magic = buffer.readUInt32LE(0);
  if (magic !== GLB_MAGIC) throw new Error("Invalid GLB magic header (expected glTF binary).");
  const version = buffer.readUInt32LE(4);
  if (version !== 2) throw new Error(`Unsupported glTF version ${version} (expected 2).`);

  let offset = 12;
  let gltf = null;
  let binChunk = null;

  while (offset + 8 <= buffer.length) {
    const chunkLen = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const chunkData = buffer.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === CHUNK_JSON && !gltf) {
      gltf = JSON.parse(chunkData.toString("utf8"));
    } else if (chunkType === CHUNK_BIN && !binChunk) {
      binChunk = chunkData;
    }
    offset += 8 + chunkLen;
  }

  if (!gltf) throw new Error("GLB is missing its JSON chunk.");

  const accessors = gltf.accessors ?? [];
  const bufferViews = gltf.bufferViews ?? [];
  let triangles = 0;
  let minPos = [Infinity, Infinity, Infinity];
  let maxPos = [-Infinity, -Infinity, -Infinity];
  let hasBounds = false;

  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const mode = prim.mode ?? 4;
      let count = 0;
      if (prim.indices !== undefined && accessors[prim.indices]) {
        count = accessors[prim.indices].count ?? 0;
      } else if (prim.attributes?.POSITION !== undefined && accessors[prim.attributes.POSITION]) {
        count = accessors[prim.attributes.POSITION].count ?? 0;
      }
      if (mode === 4) triangles += Math.floor(count / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2);

      const posAcc = prim.attributes?.POSITION !== undefined ? accessors[prim.attributes.POSITION] : null;
      if (posAcc?.min?.length === 3 && posAcc?.max?.length === 3) {
        hasBounds = true;
        for (let i = 0; i < 3; i += 1) {
          minPos[i] = Math.min(minPos[i], posAcc.min[i]);
          maxPos[i] = Math.max(maxPos[i], posAcc.max[i]);
        }
      }
    }
  }

  const images = (gltf.images ?? []).map((img, index) => {
    const mimeType = img.mimeType || "unknown";
    let dims = null;
    if (binChunk && img.bufferView !== undefined && bufferViews[img.bufferView]) {
      const bv = bufferViews[img.bufferView];
      const start = bv.byteOffset ?? 0;
      const slice = binChunk.subarray(start, start + bv.byteLength);
      dims = detectImageDimensions(slice, mimeType);
    }
    return {
      index,
      name: img.name || `image_${index}`,
      mimeType,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
    };
  });

  return {
    bytes: buffer.length,
    triangles,
    materials: (gltf.materials ?? []).length,
    animations: (gltf.animations ?? []).length,
    cameras: (gltf.cameras ?? []).length,
    extensionsUsed: gltf.extensionsUsed ?? [],
    extensionsRequired: gltf.extensionsRequired ?? [],
    images,
    sizeMeters: hasBounds
      ? [
          Number((maxPos[0] - minPos[0]).toFixed(3)),
          Number((maxPos[1] - minPos[1]).toFixed(3)),
          Number((maxPos[2] - minPos[2]).toFixed(3)),
        ]
      : null,
  };
}

export function inspectGlbFile(filePath) {
  return inspectGlbBuffer(readFileSync(filePath));
}
