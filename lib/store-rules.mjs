const MB = 1024 * 1024;

export const SHOPIFY_LIMITS = { maxMb: 500, keptUnderMb: 15, targetMb: 4, maxTexture: 2048 };
export const GOOGLE_LIMITS = { maxMb: 15, recommendedMb: 10, recommendedTexture: 4096, maxTexture: 8192 };
export const AMAZON_LIMITS = { maxTriangles: 200_000, minTexture: 2048, maxTexture: 4096 };
export const AMAZON_EXTENSIONS = new Set([
  "KHR_materials_sheen",
  "KHR_materials_transmission",
  "KHR_materials_clearcoat",
  "KHR_materials_ior",
  "KHR_materials_volume",
  "KHR_draco_mesh_compression",
  "KHR_interactivity",
]);

const CORE_TEXTURES = new Set(["image/png", "image/jpeg", "image/jpg"]);
const isPowerOfTwo = (n) => n > 0 && (n & (n - 1)) === 0;

function formatBytes(bytes) {
  if (bytes >= MB) return `${(bytes / MB).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function checkStores(info) {
  const mb = info.bytes / MB;
  const size = formatBytes(info.bytes);
  const sides = info.images.flatMap((img) => [img.width ?? 0, img.height ?? 0]);
  const largestTex = Math.max(0, ...sides) || null;
  const draco = info.extensionsUsed.includes("KHR_draco_mesh_compression");
  const nonCoreTextures = info.images.filter((img) => !CORE_TEXTURES.has(img.mimeType)).length;

  const shopify = [
    mb > SHOPIFY_LIMITS.maxMb
      ? { label: "File size", status: "over", detail: `${size} exceeds Shopify's ${SHOPIFY_LIMITS.maxMb} MB cap.` }
      : mb > SHOPIFY_LIMITS.keptUnderMb
        ? { label: "File size", status: "fix", detail: `${size} exceeds 15 MB: Shopify auto-optimizes files over 15 MB, altering geometry and textures.` }
        : mb > SHOPIFY_LIMITS.targetMb
          ? { label: "File size", status: "note", detail: `${size} is kept untouched (<15 MB) but exceeds Shopify's ~4 MB mobile target.` }
          : { label: "File size", status: "ready", detail: `${size} (under 4 MB mobile target and 15 MB auto-optimize line).` },
    draco
      ? { label: "iPhone AR (USDZ)", status: "fix", detail: "Uses KHR_draco_mesh_compression. USDZ does not support Draco; Shopify's iPhone AR USDZ auto-conversion frequently fails on Draco GLBs." }
      : { label: "iPhone AR (USDZ)", status: "ready", detail: "No Draco compression, safe for Shopify's automatic USDZ conversion." },
    largestTex === null
      ? { label: "Textures", status: "note", detail: "No embedded textures (material colors only)." }
      : largestTex > SHOPIFY_LIMITS.maxTexture || nonCoreTextures > 0
        ? {
            label: "Textures",
            status: "fix",
            detail: [
              largestTex > SHOPIFY_LIMITS.maxTexture ? `Largest texture is ${largestTex}px (Shopify checklist max: 2048px).` : null,
              nonCoreTextures > 0 ? `${nonCoreTextures} texture(s) are not PNG/JPEG (Shopify checklist prefers JPG).` : null,
            ].filter(Boolean).join(" "),
          }
        : { label: "Textures", status: "ready", detail: `Largest texture is ${largestTex}px, PNG/JPEG.` },
    info.materials > 1
      ? { label: "Materials", status: "note", detail: `${info.materials} materials (Shopify checklist prefers 1 material where practical).` }
      : { label: "Materials", status: "ready", detail: `${info.materials} material.` },
  ];

  const google = [
    mb > GOOGLE_LIMITS.maxMb
      ? { label: "File size", status: "over", detail: `${size} exceeds Google Merchant Center's 15 MB hard limit (disapproved for 3D).` }
      : mb > GOOGLE_LIMITS.recommendedMb
        ? { label: "File size", status: "fix", detail: `${size} is under 15 MB max but over Google's 10 MB recommendation.` }
        : { label: "File size", status: "ready", detail: `${size} (within Google's 10 MB recommendation).` },
    largestTex === null
      ? { label: "Textures", status: "note", detail: "No embedded textures." }
      : largestTex > GOOGLE_LIMITS.maxTexture
        ? { label: "Textures", status: "over", detail: `Largest texture is ${largestTex}px (exceeds 8K mobile max).` }
        : largestTex > GOOGLE_LIMITS.recommendedTexture
          ? { label: "Textures", status: "fix", detail: `Largest texture is ${largestTex}px (Google recommends 4K / 4096px max).` }
          : { label: "Textures", status: "ready", detail: `Largest texture is ${largestTex}px (within 4K recommendation).` },
  ];

  const sized = info.images.filter((img) => img.width && img.height);
  const smallMaps = sized.filter((img) => Math.max(img.width, img.height) < AMAZON_LIMITS.minTexture).length;
  const largeMaps = sized.filter((img) => Math.max(img.width, img.height) > AMAZON_LIMITS.maxTexture).length;
  const nonSquareOrNonPot = sized.filter((img) => img.width !== img.height || !isPowerOfTwo(img.width)).length;
  const unlistedExt = info.extensionsUsed.filter((ext) => !AMAZON_EXTENSIONS.has(ext));
  const hasLights = info.extensionsUsed.includes("KHR_lights_punctual");

  const amazon = [
    info.triangles > AMAZON_LIMITS.maxTriangles
      ? { label: "Triangles", status: "over", detail: `${info.triangles.toLocaleString("en-US")} triangles exceeds Amazon's 200,000 limit.` }
      : { label: "Triangles", status: "ready", detail: `${info.triangles.toLocaleString("en-US")} triangles (limit: 200,000).` },
    largestTex === null
      ? { label: "Textures", status: "fix", detail: "No textures (Amazon requires PBR BaseColor, metallic, and roughness maps)." }
      : nonCoreTextures > 0 || smallMaps > 0 || largeMaps > 0 || nonSquareOrNonPot > 0
        ? {
            label: "Textures",
            status: "fix",
            detail: [
              nonCoreTextures > 0 ? `${nonCoreTextures} texture(s) not PNG/JPEG.` : null,
              smallMaps > 0 ? `${smallMaps} texture(s) under 2048px (Amazon requires 2K-4K).` : null,
              largeMaps > 0 ? `${largeMaps} texture(s) over 4096px.` : null,
              nonSquareOrNonPot > 0 ? `${nonSquareOrNonPot} texture(s) not square power-of-two.` : null,
            ].filter(Boolean).join(" "),
          }
        : { label: "Textures", status: "ready", detail: "PNG/JPEG, square power-of-two, 2K-4K." },
    info.animations > 0 || info.cameras > 0 || hasLights
      ? { label: "Scene", status: "fix", detail: `Contains animations (${info.animations}), cameras (${info.cameras}), or lights (${hasLights ? "yes" : "no"}). Amazon allows none of these.` }
      : { label: "Scene", status: "ready", detail: "No animations, cameras, or lights." },
    unlistedExt.length > 0
      ? { label: "Extensions", status: "fix", detail: `Unlisted glTF extensions: ${unlistedExt.join(", ")}.` }
      : { label: "Extensions", status: "ready", detail: "Only Amazon-supported glTF extensions." },
  ];

  const summarize = (rows) =>
    rows.some((r) => r.status === "over") ? "OVER" : rows.some((r) => r.status === "fix") ? "FIX" : "READY";

  return [
    { id: "shopify", store: "Shopify", verdict: summarize(shopify), rows: shopify },
    { id: "google", store: "Google Merchant Center", verdict: summarize(google), rows: google },
    { id: "amazon", store: "Amazon Seller Central", verdict: summarize(amazon), rows: amazon },
  ];
}
