import { Link } from "@tanstack/react-router";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import {
  AuthProvidersManageScope,
  type ModelSelection,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type UploadChatAttachment,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, FolderIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { randomUUID } from "../../lib/utils";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import {
  getDefaultProviderInstanceModel,
  isProviderInstancePickerReady,
  providerInstanceEntriesFor,
} from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { useEnvironmentScope } from "../../state/session";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { toastManager } from "../ui/toast";

export function projectKey(project: Pick<EnvironmentProject, "environmentId" | "id">) {
  return scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
}

export function ProjectPicker({
  projects,
  selected,
  onPick,
  disabled,
  allowAll = false,
  fill = false,
}: {
  projects: readonly EnvironmentProject[];
  selected: EnvironmentProject | null;
  onPick: (target: EnvironmentProject | null) => void;
  disabled: boolean;
  allowAll?: boolean;
  fill?: boolean;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const shown = projects.filter((p) =>
    (p.title + " " + p.workspaceRoot).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  function pick(project: EnvironmentProject | null) {
    onPick(project);
    setOpen(false);
    setFilter("");
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className={fill ? "w-full min-w-0" : "max-w-full"}
            size={fill ? "lg-touch" : allowAll ? "filter-touch" : "sm-touch"}
            disabled={disabled}
            aria-label={gt`Select project`}
          />
        }
      >
        <FolderIcon />
        <span
          className={
            fill ? "min-w-0 flex-1 truncate text-left" : "max-w-36 truncate max-sm:max-w-28"
          }
        >
          {selected?.title ?? (allowAll ? gt`All projects` : gt`Select project`)}
        </span>
        <ChevronDownIcon />
      </PopoverTrigger>
      <PopoverPopup align="start" width="md">
        <Input
          type="search"
          value={filter}
          onValueChange={setFilter}
          placeholder={gt`Search by name or path`}
          aria-label={gt`Search by name or path`}
        />
        <div className="mt-2 max-h-64 overflow-auto">
          {allowAll && !filter && (
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-md px-2 py-2 text-sm hover:bg-accent"
              onClick={() => pick(null)}
            >
              {gt`All projects`}
              {!selected && <CheckIcon className="size-4" />}
            </button>
          )}
          {shown.map((p) => (
            <button
              type="button"
              key={projectKey(p)}
              onClick={() => pick(p)}
              className="group flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{p.title}</span>
                <span className="block text-xs wrap-anywhere text-muted-foreground">
                  {p.workspaceRoot}
                  {projects.some((other) => other.environmentId !== p.environmentId) && (
                    <span className="block">{p.environmentId}</span>
                  )}
                </span>
              </span>
              {selected && projectKey(selected) === projectKey(p) && (
                <CheckIcon className="size-4 shrink-0" />
              )}
            </button>
          ))}
          {!shown.length && (
            <p className="p-2 text-xs text-muted-foreground">{gt`No matching projects`}</p>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function useProjectModel(
  project: EnvironmentProject,
  access: { allowed: boolean; problem: string | null },
  current?: { modelSelection: ModelSelection },
) {
  const gt = useGT();
  const environmentId = project.environmentId;
  const { allowed, problem } = access;
  const settings = useEnvironmentSettings(environmentId);
  const canConfigure = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const entries = providerInstanceEntriesFor(providers, settings, project.id).filter(
    isProviderInstancePickerReady,
  );
  const [choice, setChoice] = useState<ModelSelection | null>(null);
  const projectDefaults = settings.projectSettingsOverrides[project.id];
  const preferred =
    choice ??
    current?.modelSelection ??
    project.defaultModelSelection ??
    (projectDefaults?.defaultModelSelection === undefined
      ? settings.defaultModelSelection
      : projectDefaults.defaultModelSelection);
  const entry = preferred
    ? entries.find((item) => item.instanceId === preferred.instanceId)
    : entries[0];
  const slug =
    entry && (preferred?.model ?? getDefaultProviderInstanceModel(providers, entry.instanceId));
  const model = entry && slug ? (preferred ?? { instanceId: entry.instanceId, model: slug }) : null;
  const options = new Map(entries.map((item) => [item.instanceId, item.models]));
  const picker =
    entries.length > 0 ? (
      <ProviderModelPicker
        environmentId={environmentId}
        workspaceCwd={project.workspaceRoot}
        activeInstanceId={model?.instanceId ?? entries[0]!.instanceId}
        model={model?.model ?? ""}
        instanceEntries={entries}
        modelOptionsByInstance={options}
        lockedProvider={null}
        size="sm"
        disabled={!allowed}
        {...(!model ? { triggerLabel: gt`Choose a model` } : {})}
        onInstanceModelChange={(instanceId, name) => setChoice({ instanceId, model: name })}
      />
    ) : (
      <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {gt`No model connected`}
        {canConfigure && (
          <Link
            to="/settings/providers"
            search={{ environmentId }}
            className="font-medium text-info underline-offset-2 hover:underline"
          >{gt`Open provider settings`}</Link>
        )}
      </span>
    );
  return { model, allowed, problem, picker };
}

function loadImage(file: File) {
  return new Promise<UploadChatAttachment & { localKey: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onabort = () => reject(reader.error);
    reader.onload = () =>
      resolve({
        type: "image",
        localKey: randomUUID(),
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataUrl: String(reader.result),
      });
    reader.readAsDataURL(file);
  });
}

export type ChatImageDraft = readonly (UploadChatAttachment & { localKey: string })[];

export function useChatImages(
  disabled: boolean,
  limit = PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  draft?: {
    images: ChatImageDraft;
    update: (change: (previous: ChatImageDraft) => ChatImageDraft) => void;
  },
) {
  const gt = useGT();
  const input = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState<ChatImageDraft>([]);
  const images = draft?.images ?? local;
  const update = draft?.update ?? setLocal;
  const [loading, setLoading] = useState(false);
  async function attach(files: FileList | readonly File[]) {
    const added = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (disabled || loading || !added.length) return false;
    if (
      images.length + added.length > limit ||
      added.some(
        (file) =>
          file.size > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES ||
          !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type),
      )
    ) {
      toastManager.add({
        type: "error",
        title: gt`Use PNG, JPEG, WebP or GIF images up to 10 MB each.`,
      });
      return false;
    }
    setLoading(true);
    const loaded = await Promise.all(added.map(loadImage)).catch(() => null);
    if (loaded) update((previous) => [...previous, ...loaded]);
    else toastManager.add({ type: "error", title: gt`Could not read the image.` });
    setLoading(false);
    return loaded !== null;
  }
  const attachButton = (
    <>
      <input
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        ref={input}
        onChange={(event) => {
          if (event.target.files) void attach(event.target.files);
          event.target.value = "";
        }}
      />
      <Button
        size="icon-touch"
        variant="ghost"
        disabled={disabled || loading}
        aria-label={gt`Attach images`}
        onClick={() => input.current?.click()}
      >
        <ImagePlusIcon />
      </Button>
    </>
  );
  const thumbnails = images.length > 0 && (
    <div className="flex gap-2 overflow-x-auto px-3 py-1">
      {images.map((image) => (
        <span key={image.localKey} className="relative shrink-0">
          <img
            src={image.dataUrl}
            alt={image.name}
            className="size-14 rounded-lg border object-cover"
          />
          <span className="absolute right-0 top-0 rounded-full bg-background">
            <Button
              size="icon-xs"
              variant="ghost"
              disabled={disabled}
              aria-label={gt`Remove image`}
              onClick={() =>
                update((previous) => previous.filter((item) => item.localKey !== image.localKey))
              }
            >
              <XIcon />
            </Button>
          </span>
        </span>
      ))}
    </div>
  );
  return {
    images: images.map(({ localKey: _key, ...image }) => image),
    loading,
    attachButton,
    thumbnails,
    attach,
    clear: () => update(() => []),
  };
}
