import { get, head, put, BlobPreconditionFailedError } from "@vercel/blob";
import { MAX_STATE_BYTES } from "./registry.mjs";

const path = "community/catalog-v1.json";
export function createStore(blob) {
  return {
    async load() {
      const response = await blob.get(path, { access: "private", useCache: false });
      if (response === null) return null;
      if (
        response.statusCode !== 200 ||
        response.blob.size > MAX_STATE_BYTES ||
        !response.blob.etag
      )
        throw new Error("Unexpected gallery response");
      const state = await new Response(response.stream).json();
      return { state, etag: response.blob.etag };
    },
    async save(data, etag) {
      // A compressed private GET may return W/"..." while the Blob write API
      // requires the strong ETag. Only use HEAD if it identifies the same revision.
      // A later race is still caught by the conditional PUT.
      if (etag?.startsWith("W/")) {
        const metadata = await blob.head(path);
        if (!metadata.etag || etag !== "W/" + metadata.etag) return false;
        etag = metadata.etag;
      }
      try {
        await blob.put(path, data, {
          access: "private",
          contentType: "application/json",
          addRandomSuffix: false,
          ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
        });
        return true;
      } catch (e) {
        if (
          e instanceof BlobPreconditionFailedError ||
          (!etag && e instanceof Error && /already exists/i.test(e.message))
        )
          return false;
        throw e;
      }
    },
  };
}

export const store = createStore({ get, head, put });
