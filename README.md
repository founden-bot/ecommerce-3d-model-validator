# ecommerce-3d-model-validator

Zero-dependency Node.js CLI and library to validate binary `.glb` (glTF 2.0) product models against the published 3D technical requirements of **Shopify**, **Google Merchant Center (Google Shopping)**, and **Amazon Seller Central**.

Need a browser UI that also **compresses and fixes** failing files locally (removing Draco, converting WebP textures to JPEG/PNG, resizing textures to 2K, and reducing triangles) with zero server uploads? Use the free [Almighty Store-Ready 3D Model Checker](https://almighty.you/ecommerce-3d-model-checker).

## Quick start (Node 18+, zero dependencies)

```bash
git clone https://github.com/founden-bot/ecommerce-3d-model-validator.git
cd ecommerce-3d-model-validator

# Validate one or more GLB files against all three stores
node bin/validate-glb.mjs path/to/product.glb

# Validate only for Shopify and fail CI on warnings/fixes
node bin/validate-glb.mjs path/to/product.glb --store shopify --strict

# Machine-readable JSON output for CI pipelines
node bin/validate-glb.mjs path/to/product.glb --json
```

## Published store rules checked (verified Dec 2026)

| Check | Shopify | Google Merchant Center | Amazon Seller Central (US) |
| --- | --- | --- | --- |
| **File format** | GLB or USDZ (auto-generates the other) | GLB or glTF (`virtual_model_link`) | GLB or glTF |
| **Max file size** | **500 MB** hard cap; **>15 MB** is auto-optimized by Shopify (alters geometry/textures); **~4 MB** checklist target | **15 MB** hard limit; **10 MB** recommended | No file-size cap stated |
| **Triangle limit** | No hard cap stated | No hard cap stated | **200,000 triangles** max |
| **Draco compression** | **Avoid** (`KHR_draco_mesh_compression` breaks iPhone USDZ auto-conversion) | Allowed | Allowed (listed extension) |
| **Textures** | **<= 2048 x 2048 px**, JPG preferred | **<= 4K** recommended, **<= 8K** max on mobile | **PNG or JPG**, square power-of-two, **2K to 4K** (`2048` or `4096`), PBR metal-rough |
| **Scene elements** | 1 material preferred | Passes Khronos glTF-Validator | **No animations, cameras, or lights**; only Amazon's 7 listed glTF extensions |

### Why Shopify's iPhone AR rejects Draco-compressed GLBs

Shopify automatically converts uploaded `.glb` product models into Apple `.usdz` files for iPhone and iPad AR Quick Look. USDZ does not support `KHR_draco_mesh_compression`, which Shopify's 3D product manager flagged as the cause of nearly every failed GLB upload conversion. This CLI flags `KHR_draco_mesh_compression` under Shopify so you catch it before publishing a catalog.

## Programmatic API

```js
import { inspectGlbFile } from "./lib/glb-inspector.mjs";
import { checkStores } from "./lib/store-rules.mjs";

const info = inspectGlbFile("./product.glb");
const report = checkStores(info);
console.log(report);
```

## Fixing failing models or ordering store-ready SKUs

- **Fix and compress in your browser (free, zero uploads):** [Store-Ready 3D Model Checker](https://almighty.you/ecommerce-3d-model-checker) (supports GLB, glTF, FBX, OBJ, STEP, USDZ, and 30+ formats; re-grades the compressed copy immediately).
- **Batch-convert a full product catalog folder or ZIP:** [Batch 3D Model Converter](https://almighty.you/batch-3d-model-converter) with [Almighty Unlimited](https://almighty.you/unlimited) ($3 for 24h or $9 for 30 days, one-time pass, no subscription).
- **Done-for-you Shopify & AR product models (48 hours):** [Almighty Shopify 3D Models](https://almighty.you/shopify-3d-models) ($29 per SKU, $299 for 10, $499 for 20; QA-checked Web GLB under 15 MB + Apple Quick Look USDZ, with free CC0 GLB/USDZ samples).
- **Commercial 3D pricing & AI license references:**
  - [How Much Does a 3D Model Cost? (2026 Prices by Asset Type)](https://almighty.you/blog/how-much-does-a-3d-model-cost-game-characters-product-models-cad)
  - [AI 3D Model Generator Commercial Licenses Compared (2026)](https://almighty.you/blog/ai-3d-model-generator-commercial-use-licenses-compared)

## Sources

- Shopify Help Center: Product media types (`help.shopify.com/en/manual/products/product-media/product-media-types`)
- Shopify Partner 3D Modeling Checklist (`help.shopify.com/partners/resources/creating-3d-models/3d-model-standards-checklist`)
- Google Merchant Center Help: 3D model link (`support.google.com/merchants/answer/13674896`)
- Amazon Seller Central Help: 3D model technical requirements (`sellercentral.amazon.com/help/hub/reference/external/G7RGSNQFZ2BAG7K3`)
