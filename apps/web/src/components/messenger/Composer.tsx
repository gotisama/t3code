import type { MessengerBot, MessengerMessage, UploadChatImageAttachment } from "@t3tools/contracts";
import { addresses, everyoneAliases, normalizeName } from "@t3tools/shared/messengerMentions";
import { useGT } from "gt-react";
import { ArrowUpIcon, AtSignIcon, CheckIcon, CornerUpLeftIcon, XIcon } from "lucide-react";
import { useRef, useState, type ReactNode, type RefObject } from "react";

import { useSoftwareKeyboardOpen } from "../../hooks/useSoftwareKeyboardOpen";
import { ComposerSurface, composerMainSurfaceClassName } from "../chat/ComposerSurface";
import { cn } from "../../lib/utils";
import { useChatImages, type ChatImageDraft } from "../chat/ProjectFields";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Invite, type Invitation } from "./Invite";
import { Portrait } from "./Portrait";

export type Composition = {
  text: string;
  ordered?: boolean;
  images: ReadonlyArray<UploadChatImageAttachment>;
};
export type RoomDraft = {
  text: string;
  reply?: MessengerMessage | undefined;
  version: number;
  images?: ChatImageDraft;
  consultants?: Invitation;
  coordinate?: boolean;
  ordered?: boolean;
};
export type SetRoomDraft = (next: RoomDraft | ((old: RoomDraft) => RoomDraft)) => void;

export function Composer({
  name,
  members,
  inputRef,
  colleagues = [],
  draft,
  setDraft,
  disabled,
  submit,
  controls,
  version,
}: {
  name: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  colleagues?: readonly MessengerBot[];
  members: readonly Pick<MessengerBot, "name" | "avatar" | "role">[];
  draft: RoomDraft;
  setDraft: SetRoomDraft;
  disabled: boolean;
  submit: (message: Composition) => Promise<boolean>;
  controls?: ReactNode;
  version: number;
}) {
  const gt = useGT();
  const keyboardOpen = useSoftwareKeyboardOpen();
  const localInput = useRef<HTMLTextAreaElement>(null);
  const input = inputRef ?? localInput;
  const images = useChatImages(disabled, 6, {
    images: draft.images ?? [],
    update: (change) => setDraft((old) => ({ ...old, images: change(old.images ?? []) })),
  });
  const [menu, setMenu] = useState<{ start: number; end: number; index: number } | null>(null);
  const group = members.length > 1;
  const { text, reply } = draft;
  const invited = draft.consultants ?? [];
  const mentions = group ? addresses(text) : [];
  const named = mentions.map((key) => members.find((m) => normalizeName(m.name) === key)?.name);
  const canOrder = named.length > 1 && named.every(Boolean);
  const order = canOrder && draft.ordered ? named.join(" → ") : "";
  const names = invited
    .map((peer) => colleagues.find((bot) => bot.id === peer.botId)?.name)
    .join(" · ");
  const changed =
    (draft.version !== version &&
      (!!text || !!reply || images.images.length > 0 || !!invited.length)) ||
    invited.some(
      (peer) => !colleagues.some((bot) => bot.id === peer.botId && bot.version === peer.version),
    );
  const query = menu ? text.slice(menu.start + 1, menu.end).toLowerCase() : "";
  const options =
    group && menu
      ? [
          ...members.map((m) => ({ name: m.name, avatar: m.avatar, description: m.role })),
          {
            name: everyoneAliases.find((key) => key.startsWith(query)) ?? "everyone",
            avatar: null,
            description: gt`Everyone in this group`,
          },
        ].filter((m) => m.name.toLowerCase().startsWith(query))
      : [];
  const valid =
    !disabled && !changed && !images.loading && (!!text.trim() || images.images.length > 0);

  function mention(name: string) {
    const start = menu?.start ?? input.current?.selectionStart ?? text.length;
    const end = menu?.end ?? input.current?.selectionEnd ?? start;
    const prefix = text.slice(0, start);
    const added =
      (/[\s,，。!！?？;；:(：（、]$/u.test(prefix) || !prefix ? "" : " ") + "@" + name + " ";
    const caret = start + added.length;
    setDraft({ ...draft, text: prefix + added + text.slice(end) });
    setMenu(null);
    const node = input.current;
    node?.focus();
    node?.ownerDocument.defaultView?.requestAnimationFrame(() =>
      node.setSelectionRange(caret, caret),
    );
  }
  async function send() {
    if (!valid) return;
    setMenu(null);
    if (
      await submit({
        text: text.trim(),
        images: images.images,
        ...(order ? { ordered: true } : {}),
      })
    ) {
      setDraft({ text: "", version });
      if (keyboardOpen) input.current?.blur();
      else input.current?.focus();
    }
  }
  return (
    <div className="relative mx-auto w-full max-w-(--chat-content-max-width) px-3 pb-3 @2xl:px-6 @2xl:pb-5">
      {!!options.length && (
        <div
          className="absolute bottom-full left-3 z-10 mb-1 max-h-[40dvh] w-72 max-w-5/6 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
          role="listbox"
          aria-label={gt`Mention`}
        >
          {options.map((option, i) => (
            <button
              type="button"
              key={option.name}
              role="option"
              aria-selected={menu?.index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => mention(option.name)}
              className={cn(
                "flex w-full min-w-0 items-center gap-2 rounded-lg p-2 text-left hover:bg-muted",
                menu?.index === i && "bg-accent",
              )}
            >
              {option.avatar === null ? (
                <AtSignIcon className="size-6" />
              ) : (
                <Portrait index={option.avatar} className="size-6 rounded-lg" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium phone:text-mobile-body">
                  {option.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground phone:text-mobile-label">
                  {option.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <ComposerSurface.Shell className="phone:before:rounded-mobile-composer">
        <ComposerSurface.Host className="phone:rounded-mobile-composer">
          <div className={composerMainSurfaceClassName("phone:rounded-mobile-composer")}>
            {changed && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-t-2xl bg-warning-surface px-3 py-2 text-xs text-warning"
              >
                {gt`Members or settings changed. Review the recipients.`}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDraft({ text, version, images: draft.images ?? [] })}
                >{gt`Keep draft`}</Button>
              </div>
            )}
            {reply && (
              <div className="mx-2 mt-2 flex min-w-0 items-center gap-2 rounded-lg bg-muted px-2 py-1.5 text-xs text-muted-foreground">
                <CornerUpLeftIcon className="size-3.5 shrink-0" />
                <span className="max-w-24 truncate font-medium text-foreground">
                  {reply.authorName || gt`You`}
                </span>
                <span className="min-w-0 flex-1 truncate">{reply.text || gt`Image`}</span>
                <Button
                  size="icon-touch"
                  variant="ghost"
                  aria-label={gt`Cancel reply`}
                  onClick={() => setDraft({ ...draft, reply: undefined })}
                >
                  <XIcon />
                </Button>
              </div>
            )}
            {!!invited.length && (
              <div className="mx-2 mt-2 flex min-w-0 items-center gap-1.5 rounded-lg bg-info/10 px-2 py-1.5 text-xs text-info">
                <span className="min-w-0 flex-1 truncate">
                  {draft.coordinate
                    ? gt`Assign within ${{ names }}`
                    : gt`Also sharing with ${{ names }}`}
                </span>
                <Button
                  size="icon-touch"
                  variant="ghost"
                  aria-label={gt`Cancel invitation`}
                  onClick={() => setDraft({ ...draft, consultants: [], coordinate: false })}
                >
                  <XIcon />
                </Button>
              </div>
            )}
            {canOrder && (
              <div className="mx-2 mt-2 flex min-w-0 flex-wrap items-center gap-1 rounded-lg bg-muted/60 px-2 py-1 text-xs">
                <span className="min-w-20 flex-1 text-muted-foreground wrap-anywhere">
                  {order || gt`Reply in parallel`}
                </span>
                <Button
                  size="sm"
                  variant={order ? "secondary" : "ghost"}
                  disabled={disabled}
                  aria-pressed={!!order}
                  onClick={() => setDraft({ ...draft, ordered: !order })}
                >
                  {order && <CheckIcon />}
                  {gt`Follow mention order`}
                </Button>
              </div>
            )}
            {images.thumbnails}
            <div className="max-h-[min(--spacing(52),32dvh)] overflow-auto px-1 pt-1 text-base sm:text-sm phone:px-1.5 phone:pt-2 phone:text-mobile-body">
              <Textarea
                unstyled
                ref={input}
                rows={1}
                className="block [&>textarea]:block [&>textarea]:resize-none"
                disabled={disabled}
                maxLength={60000}
                aria-label={gt`Write a message`}
                placeholder={
                  group ? gt`Message the group or @ an assistant` : gt`Message ${{ name }}`
                }
                value={text}
                onChange={(e) => {
                  const value = e.target.value;
                  const end = e.target.selectionStart;
                  const match = /(?:^|[\s,，。!！?？;；:(：（、])([@＠][\p{L}\p{N}_-]*)$/u.exec(
                    value.slice(0, end),
                  );
                  setDraft({
                    ...draft,
                    text: value,
                    ...(draft.ordered && addresses(value).length < 2 ? { ordered: false } : {}),
                    ...(!changed ? { version } : {}),
                  });
                  setMenu(group && match ? { start: end - match[1]!.length, end, index: 0 } : null);
                }}
                onPointerDown={() => setMenu(null)}
                onBlur={(e) => {
                  if (!e.relatedTarget?.closest('[role="option"]')) setMenu(null);
                }}
                onPaste={(e) => {
                  if (e.clipboardData.files.length > 0) {
                    e.preventDefault();
                    void images.attach(e.clipboardData.files);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (menu && e.key === "Escape") {
                    e.preventDefault();
                    setMenu(null);
                    return;
                  }
                  if (menu && options.length > 0 && !e.shiftKey) {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      setMenu({
                        ...menu,
                        index:
                          (menu.index + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
                          options.length,
                      });
                      return;
                    }
                    if (e.key === "Enter" || e.key === "Tab") {
                      e.preventDefault();
                      mention(options[menu.index]!.name);
                      return;
                    }
                  }
                  if (e.key === "Enter" && !e.shiftKey && !keyboardOpen) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
            </div>
            <div className="flex min-w-0 items-center gap-1 px-2 pb-2 phone:gap-0 phone:pb-1.5">
              {images.attachButton}
              {!group && !!colleagues.length && !reply && (
                <Invite
                  name={name}
                  choices={colleagues}
                  selection={invited}
                  disabled={disabled}
                  coordinate={!!draft.coordinate}
                  change={(consultants, coordinate) =>
                    setDraft({ ...draft, consultants, coordinate })
                  }
                />
              )}
              {group && (
                <Button
                  variant="ghost"
                  size="icon-touch"
                  aria-label={gt`Mention`}
                  disabled={disabled}
                  onClick={() => {
                    const start = input.current?.selectionStart ?? text.length;
                    input.current?.focus();
                    setMenu(menu ? null : { start, end: start, index: 0 });
                  }}
                >
                  <AtSignIcon />
                </Button>
              )}
              <div className="min-w-0 flex-1 truncate text-xs text-muted-foreground phone:text-mobile-label">
                {canOrder ? null : controls}
              </div>
              <button
                type="button"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-message-action text-message-action-foreground hover:bg-message-action-hover disabled:opacity-64 phone:size-11"
                onPointerDown={(event) => event.preventDefault()}
                disabled={!valid}
                onClick={() => void send()}
                aria-label={gt`Send`}
              >
                <ArrowUpIcon className="size-4 phone:size-5" />
              </button>
            </div>
          </div>
        </ComposerSurface.Host>
      </ComposerSurface.Shell>
    </div>
  );
}
