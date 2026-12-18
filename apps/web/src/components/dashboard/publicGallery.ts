import * as Schema from "effect/Schema";
import { bytesToHex } from "@noble/hashes/utils";
import { creatorIdFromKey } from "./community.logic";
import type { CommunitySource } from "@t3tools/contracts";
import { getLocalStorageItem, setLocalStorageItem } from "../../hooks/useLocalStorage";
import { CommunityError } from "./communityClient";

const keySchema = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
export function creatorKey(profile: string, create = false) {
  const name = profile + ":community-owner:v1";
  try {
    const old = getLocalStorageItem(name, keySchema);
    if (old) return old;
    if (!create) return null;
    const key = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    setLocalStorageItem(name, key, keySchema);
    if (getLocalStorageItem(name, keySchema) === key) return key;
  } catch {
    if (!create) return null;
  }
  throw new CommunityError({ code: "storage" });
}
export function requireCreator(profile: string) {
  const key = creatorKey(profile, true);
  if (!key) throw new CommunityError({ code: "storage" });
  return key;
}
export function localCreatorId(profile: string) {
  const key = creatorKey(profile);
  return key ? creatorIdFromKey(key) : null;
}
export function isPublisher(profile: string, source: CommunitySource) {
  return source.channel === "gallery" && source.publisherId === localCreatorId(profile);
}
