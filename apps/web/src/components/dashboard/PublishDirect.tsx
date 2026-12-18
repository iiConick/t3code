import { useState } from "react";
import { useGT } from "gt-react";
import type { CommunityListing, DashboardAddon } from "@t3tools/contracts";
import {
  CheckIcon,
  CopyIcon,
  GlobeIcon,
  LoaderCircleIcon,
  ShieldAlertIcon,
  PencilIcon,
} from "lucide-react";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { EntryIcon, Modal } from "./parts";
import { portable, type Entry, type Portable } from "./catalog";
import { AddonEditor } from "./AddonEditor";
import type { Space } from "./useDashboard";
import { AddonText, CommunityPublish, SourceLink } from "./CommunityActions";
import { CommunityFailure } from "./CommunityPreview";
import { normalizedAddon, pinnedLink, publicRisk, PUBLIC_SITE } from "./community.logic";
import { publishCommunity } from "./communityClient";
import { requireCreator } from "./publicGallery";

type Props = { space: Space; item: Entry; onPublished: () => void };
export function PublishDirect(props: Props) {
  const [stage, setStage] = useState<"review" | "edit" | "github">("review");
  const [draft, setDraft] = useState<DashboardAddon | null>(null);
  if (!props.item.addon) return null;
  const item = draft ? portable("public-draft", "file", draft) : props.item;
  const back = () => setStage("review");
  if (stage === "edit")
    return (
      <AddonEditor
        space={props.space}
        initial={item}
        publicCopy={{
          cancel: back,
          review: (value) => {
            setDraft(value);
            back();
          },
        }}
      />
    );
  if (stage === "github") return <CommunityPublish space={props.space} item={item} back={back} />;
  return (
    <PublishToGallery
      {...props}
      item={item}
      edit={() => setStage("edit")}
      github={() => setStage("github")}
    />
  );
}
function PublishToGallery({
  space,
  item,
  github,
  onPublished,
  edit,
}: Props & { item: Portable; github: () => void; edit: () => void }) {
  const gt = useGT();
  const addon = normalizedAddon(item.addon);
  const problem = publicRisk(addon, "gallery");
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [posted, setPosted] = useState<CommunityListing | null>(null);
  const [copied, setCopied] = useState(false);
  const close = () => {
    if (pending) return;
    space.show(null);
    if (posted) onPublished();
  };
  const publish = async () => {
    if (!consent || pending || posted || problem) return;
    setFailure(null);
    setPending(true);
    try {
      const listing = await publishCommunity(addon, requireCreator(space.key));
      setPosted(listing);
    } catch (error) {
      setFailure(error);
    } finally {
      setPending(false);
    }
  };
  if (posted) {
    const link = pinnedLink(posted.source);
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      } catch {
        const field = document.getElementById("published-link");
        if (field instanceof HTMLInputElement) {
          field.focus();
          field.select();
        }
      }
    };
    return (
      <Modal
        title={gt`Published to the gallery`}
        description={posted.addon.name}
        icon={<EntryIcon item={item} large />}
        close={close}
        footer={
          <>
            <Button variant="ghost" onClick={close}>{gt`Done`}</Button>
            <Button variant="outline" onClick={copy}>
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? gt`Copied` : gt`Copy link`}
            </Button>
            <Button
              onClick={() => {
                close();
                space.visit("community");
              }}
            >{gt`View community`}</Button>
          </>
        }
      >
        <SourceLink source={posted.source} />
        <p>{gt`Anyone can open this link. In T3, paste it into Community to review and install the add-on.`}</p>
        <input
          id="published-link"
          aria-label={gt`Copy link`}
          className="w-full rounded-lg border p-2 text-xs"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
        />
        <p className="text-xs text-muted-foreground">{gt`Use Mine in this profile to unlist it. Installed copies will keep working.`}</p>
      </Modal>
    );
  }
  return (
    <Modal
      title={gt`Review public listing`}
      description={addon.name}
      icon={<EntryIcon item={item} large />}
      close={close}
      footer={
        <>
          <Button variant="ghost" disabled={pending} onClick={close}>{gt`Cancel`}</Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={github}
          >{gt`Share via GitHub`}</Button>
          <Button disabled={!consent || !!problem || pending} onClick={publish}>
            {pending ? (
              <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
            ) : (
              <GlobeIcon />
            )}
            {pending ? gt`Publishing…` : gt`Publish to gallery`}
          </Button>
        </>
      }
    >
      <div className="space-y-1 rounded-lg border border-primary/20 bg-primary/5 p-3">
        <p className="flex items-center gap-2 font-medium">
          <GlobeIcon className="size-4 shrink-0 text-primary" />
          {gt`Public on iiConick Community`}
        </p>
        <p className="break-all text-xs text-muted-foreground">{PUBLIC_SITE}</p>
        <p className="text-xs leading-relaxed">{gt`Anyone can read, copy and adapt this text. A random creator ID is saved in this profile. Clearing local storage or switching profiles removes your ability to unlist here.`}</p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            {addon.kind === "skill" ? gt`Skill` : gt`Checklist`}
          </p>
          <Button disabled={pending} variant="outline" size="sm" onClick={edit}>
            <PencilIcon />
            {gt`Edit public copy`}
          </Button>
        </div>
        <h3 className="break-words text-base font-medium" dir="auto">
          {addon.name}
        </h3>
        <AddonText addon={addon} />
      </div>
      {problem ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border p-3 text-destructive-foreground"
        >
          <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" />
          {problem === "secret"
            ? gt`This may include a credential. Remove it before sharing.`
            : problem === "path"
              ? gt`Replace private home-directory paths with placeholders before sharing.`
              : gt`Check the text and length of this add-on.`}
        </div>
      ) : (
        <label className="flex cursor-pointer items-start gap-2 leading-relaxed">
          <Checkbox
            className="mt-0.5"
            disabled={pending}
            checked={consent}
            aria-label={gt`Confirm public sharing`}
            onCheckedChange={(checked) => setConsent(checked === true)}
          />
          {gt`I have permission to share this text publicly and have removed sensitive information.`}
        </label>
      )}
      {failure !== null ? <CommunityFailure failure={failure} /> : null}
    </Modal>
  );
}
