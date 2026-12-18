import { galleryHandler } from "../handler.mjs";
import { store } from "../storage.mjs";

export default { fetch: galleryHandler(store) };
