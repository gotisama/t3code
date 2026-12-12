import { Link } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type {
  MessageId,
  MessengerBot,
  MessengerJob,
  MessengerMessage,
  MessengerRoom,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  CheckIcon,
  CircleAlertIcon,
  CopyIcon,
  MessagesSquareIcon,
  SquareTerminalIcon,
  CornerDownRightIcon,
  UserRoundIcon,
  ReplyIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { observeResize } from "../../lib/observeResize";
import { cn } from "../../lib/utils";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatMarkdown from "../ChatMarkdown";
import { StoredImages } from "../chat/StoredImages";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import { Activity } from "./Activity";
import { Portrait } from "./Portrait";
import { useHistory, useReadState, type MessengerActions } from "./state";

const time = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
export function messageTime(timestamp: number) {
  return new Date(timestamp).toDateString() === new Date().toDateString()
    ? time.format(timestamp)
    : day.format(timestamp);
}

type Props = {
  project: EnvironmentProject;
  topicId: MessageId | undefined;
  room: MessengerRoom;
  bots: readonly MessengerBot[];
  actions: MessengerActions;
  onReply: (post: MessengerMessage) => void;
  onTopic: (post: MessengerMessage) => void;
};

function Post({
  project,
  room,
  bots,
  actions,
  onReply,
  onTopic,
  topicId,
  post,
  showOrigin,
}: Props & { post: MessengerMessage; showOrigin: boolean }) {
  const gt = useGT();
  const bot = bots.find((b) => b.id === post.authorId);
  const member = room.members.find((m) => m.botId === post.authorId);
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    onError: (error) => toastManager.add({ type: "error", title: error.message }),
  });
  const mine = !post.authorId;
  const { environmentId } = project;
  const failures = {
    dependency: gt`Skipped because a previous assistant did not return a result.`,
    stopped: gt`Stopped`,
    failed: gt`This run failed. Check the model and try again.`,
    interrupted: gt`The run was interrupted.`,
    noAnswer: gt`No final reply was returned.`,
    dispatch: gt`Could not reach the assistant. Check the project and model.`,
    handoff: gt`The assignment was invalid. No teammates were contacted.`,
  };
  const quote = post.quote && (mine || showOrigin);
  return (
    <article data-message={post.kind} className="group/post relative flex min-w-0 gap-3">
      {mine ? (
        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <UserRoundIcon className="size-4" aria-hidden />
        </div>
      ) : (
        <Portrait index={bot?.avatar ?? 7} className="size-8" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex min-h-6 flex-wrap items-center gap-x-2">
          <span className="max-w-full truncate text-sm font-semibold">
            {post.authorName || gt`You`}
          </span>
          {post.kind === "summary" && (
            <span className="rounded-md bg-info/10 px-1.5 text-xs text-info">{gt`Group summary`}</span>
          )}
          <time
            dateTime={new Date(post.createdAt).toISOString()}
            className="text-xs text-muted-foreground"
          >
            {messageTime(post.createdAt)}
          </time>
          <div className="ml-auto flex items-center gap-1 opacity-60 transition-opacity focus-within:opacity-100 group-hover/post:opacity-100 [@media(hover:hover)]:opacity-0">
            {!topicId && (
              <SharedTooltipTrigger
                label={gt`Message and replies`}
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"

                    aria-label={gt`Message and replies`}
                    onClick={() => onTopic(post)}
                  >
                    <MessagesSquareIcon />
                  </Button>
                }
              />
            )}
            {post.threadId && (
              <SharedTooltipTrigger
                label={gt`View underlying session`}
                render={
                  <Link
                    to="/$environmentId/$threadId"
                    params={buildThreadRouteParams(scopeThreadRef(environmentId, post.threadId))}

                    aria-label={gt`View underlying session`}
                    className="inline-flex size-6 items-center justify-center rounded-md hover:bg-muted"
                  >
                    <SquareTerminalIcon className="size-3.5" />
                  </Link>
                }
              />
            )}
            {post.text && (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Copy message`}
                onClick={() => copyToClipboard(post.text, undefined)}
              >
                {isCopied ? <CheckIcon /> : <CopyIcon />}
              </Button>
            )}
            {actions.canWrite && !room.archived && (!post.authorId || member) && !post.failure && (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Reply`}
                onClick={() => onReply(post)}
              >
                <ReplyIcon />
              </Button>
            )}
          </div>
        </div>
        {quote && (
          <div className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <CornerDownRightIcon className="size-3.5 shrink-0" />
            <span className="max-w-28 truncate font-medium">{post.quote?.name || gt`You`}</span>
            <span className="min-w-0 truncate">{post.quote?.text || gt`Image`}</span>
          </div>
        )}
        <div dir="auto" className="min-w-0 text-sm leading-relaxed wrap-anywhere">
          {post.text &&
            (mine ? (
              <p className="whitespace-pre-wrap">{post.text}</p>
            ) : (
              <ChatMarkdown
                text={post.text}
                cwd={project.workspaceRoot}
                environmentId={environmentId}
                threadRef={member ? scopeThreadRef(environmentId, member.threadId) : undefined}
                parseRawHtml={false}
              />
            ))}
          {post.images.length > 0 && (
            <StoredImages environmentId={environmentId} attachments={post.images} />
          )}
          {mine && post.ordered && (
            <p className="mt-1 text-xs text-info wrap-anywhere">
              {post.recipients.map((id) => bots.find((b) => b.id === id)?.name).join(" → ")}
            </p>
          )}
          {mine && room.kind === "direct" && post.recipients.length > 1 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span>{gt`Invited`}</span>
              {post.recipients
                .filter((id) => id !== room.leadId)
                .map((id) => {
                  const helper = bots.find((b) => b.id === id);
                  return helper ? (
                    <span
                      key={id}
                      className="inline-flex min-w-0 items-center gap-1 rounded-lg bg-muted px-1.5 py-1"
                    >
                      <Portrait index={helper.avatar} className="size-4 rounded-md" />
                      <span className="truncate">{helper.name}</span>
                    </span>
                  ) : null;
                })}
            </div>
          )}
          {post.assignments.length > 0 && (
            <div className="mt-2 divide-y rounded-xl border bg-muted/15 px-3">
              {post.assignments.map((a) => {
                const colleague = bots.find((b) => b.id === a.botId);
                return (
                  <div key={a.botId} className="flex items-start gap-2 py-2 text-xs leading-5">
                    <Portrait index={colleague?.avatar ?? 7} className="size-5 rounded-md" />
                    <span className="max-w-32 shrink-0 truncate font-medium">
                      {colleague?.name}
                    </span>
                    <span className="min-w-0 text-muted-foreground">
                      {a.after?.length ? (
                        <span className="mr-1 text-info">
                          {gt`After ${{ names: a.after.map((id) => bots.find((b) => b.id === id)?.name).join(" · ") }}`}
                        </span>
                      ) : null}
                      {a.task}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {post.failure && (
            <p
              className={cn(
                "flex items-center gap-1.5 text-sm",
                post.failure === "stopped" ? "text-muted-foreground" : "text-warning",
              )}
            >
              <CircleAlertIcon className="size-3.5 shrink-0" />
              {failures[post.failure]}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

function Page({ before, ...props }: Props & { before?: number }) {
  const gt = useGT();
  const [older, setOlder] = useState(false);
  const { data, failed } = useHistory(props.project.environmentId, {
    roomId: props.room.id,
    ...(before ? { before } : {}),
    ...(props.topicId ? { topicId: props.topicId } : {}),
  });
  if (!data)
    return (
      <p role="status" className="text-center text-sm text-muted-foreground">
        {failed ? gt`Could not load the conversation.` : gt`Loading conversation…`}
      </p>
    );
  return (
    <>
      {data.hasEarlier &&
        (older ? (
          <Page {...props} before={data.messages[0]!.sequence} />
        ) : (
          <div className="text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setOlder(true)}
            >{gt`Earlier messages`}</Button>
          </div>
        ))}
      {data.messages.map((post, index) => (
        <Post
          key={post.id}
          {...props}
          post={post}
          showOrigin={data.messages[index - 1]?.originId !== post.originId}
        />
      ))}
    </>
  );
}

export function Timeline({ jobs, ...props }: Props & { jobs: readonly MessengerJob[] }) {
  const { room, project, bots, actions } = props;
  const [reads, setReads] = useReadState(project.environmentId);
  const [scrolled, setScrolled] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  const { data } = useHistory(project.environmentId, {
    roomId: room.id,
    ...(props.topicId ? { topicId: props.topicId } : {}),
  });
  const lastVisible = data?.messages.at(-1)?.sequence ?? 0;
  const seen = props.topicId && lastVisible !== room.lastSequence ? 0 : lastVisible;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keep the local read watermark in sync with document visibility and the last rendered post.
  useEffect(() => {
    if (scrolled || !seen || (reads[room.id] ?? 0) >= seen) return;
    const node = pane.current;
    if (!node) return;
    const doc = node.ownerDocument;
    function mark() {
      if (doc.visibilityState === "visible" && node?.clientHeight)
        setReads((prior) => ({ ...prior, [room.id]: Math.max(prior[room.id] ?? 0, seen) }));
    }
    mark();
    doc.addEventListener("visibilitychange", mark);
    const stopObserving = observeResize(node, mark);
    return () => {
      doc.removeEventListener("visibilitychange", mark);
      stopObserving();
    };
  }, [reads, room.id, scrolled, seen, setReads]);
  const gt = useGT();
  const members = bots.filter((b) => room.members.some((m) => m.botId === b.id));
  return (
    <div
      className="scrollbar-gutter-both flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain"
      ref={pane}
      onScroll={(event) => setScrolled(event.currentTarget.scrollTop < -60)}
    >
      <div className="mx-auto flex min-h-full w-full max-w-4xl shrink-0 flex-col gap-5 px-4 py-5 @2xl:px-7">
        {data && !room.lastSequence && (
          <div className={cn("flex flex-col items-center gap-2 px-2 text-center", "my-auto py-6")}>
            <div className="mb-1 flex -space-x-1.5">
              {members.map((bot) => (
                <Portrait
                  key={bot.id}
                  index={bot.avatar}
                  className="size-12 rounded-2xl outline-2 outline-background"
                />
              ))}
            </div>
            <h3 className="text-base font-semibold">{room.name}</h3>
            <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
              {room.kind === "group"
                ? gt`Mention an assistant, reply to a message, or let the first responder coordinate.`
                : members[0]?.role}
            </p>
          </div>
        )}
        <Page {...props} />
        <Activity jobs={jobs} bots={bots} actions={actions} environmentId={project.environmentId} />
      </div>
    </div>
  );
}
