import { createFileRoute } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { ExternalLinkIcon, KanbanIcon, RefreshCwIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";

import { useOpenInSystemBrowser } from "../browser/useOpenInSystemBrowser";
import { Button } from "../components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { SidebarInset } from "../components/ui/sidebar";
import { Switch } from "../components/ui/switch";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { boardUrl, defaultBoardUrl, useShowKanbanThreads } from "../kanban";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useEnvironmentHttpBaseUrl, usePrimaryEnvironmentId } from "../state/environments";

export const Route = createFileRoute("/_chat/kanban")({ component: KanbanPage });

function KanbanPage() {
  const gt = useGT();
  const server = useEnvironmentHttpBaseUrl(usePrimaryEnvironmentId());
  const fallback = defaultBoardUrl(server);
  const [saved, setSaved] = useLocalStorage("t3code.kanban.url", "", Schema.String);
  const [showThreads, setShowThreads] = useShowKanbanThreads();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState(saved);
  const [reload, setReload] = useState(0);
  const openExternal = useOpenInSystemBrowser(null);
  const url = boardUrl(saved || fallback, window.location.origin);
  const invalid = draft.trim() !== "" && boardUrl(draft.trim(), window.location.origin) === null;
  const mixedContent = window.location.protocol === "https:" && url?.startsWith("http:");
  const title = gt`Task board`;
  const openLabel = gt`Open in browser`;
  const changeSettings = (open: boolean) => {
    if (open) setDraft(saved);
    setSettingsOpen(open);
  };

  return (
    <SidebarInset
      {...workspaceAreaProps("kanban", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h1>
        <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
          <Popover open={settingsOpen} onOpenChange={changeSettings}>
            <PopoverTrigger
              aria-label={gt`Board settings`}
              title={gt`Board settings`}
              render={<Button size="icon-sm" variant="ghost" />}
            >
              <SlidersHorizontalIcon aria-hidden />
            </PopoverTrigger>
            <PopoverPopup align="end" width="md">
              <Label className="flex w-full justify-between">
                <T>Show board threads in sidebar</T>
                <Switch checked={showThreads} onCheckedChange={setShowThreads} />
              </Label>
              <form
                className="mt-4 flex flex-col gap-2 border-t pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (invalid) return;
                  setSaved(draft.trim());
                  setSettingsOpen(false);
                }}
              >
                <Label htmlFor="kanban-url">
                  <T>Board URL</T>
                </Label>
                <Input
                  id="kanban-url"
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={fallback}
                  value={draft}
                  onValueChange={setDraft}
                  aria-invalid={invalid}
                />
                {invalid ? (
                  <p className="text-xs text-destructive" role="alert">
                    <T>
                      Use a separate HTTP or HTTPS origin without credentials, query or fragment.
                    </T>
                  </p>
                ) : null}
                <div className="flex items-center justify-between gap-2">
                  <Button size="sm" variant="ghost" type="button" onClick={() => setDraft("")}>
                    <T>Reset to default</T>
                  </Button>
                  <Button size="sm" type="submit" disabled={invalid}>
                    <T>Save</T>
                  </Button>
                </div>
              </form>
            </PopoverPopup>
          </Popover>
          {url && !mixedContent ? (
            <SharedTooltipTrigger
              label={gt`Reload`}
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={gt`Reload`}
                  onClick={() => setReload((value) => value + 1)}
                />
              }
            >
              <RefreshCwIcon aria-hidden />
            </SharedTooltipTrigger>
          ) : null}
          {url ? (
            <SharedTooltipTrigger
              label={openLabel}
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={openLabel}
                  onClick={() => void openExternal(url).catch(console.error)}
                />
              }
            >
              <ExternalLinkIcon aria-hidden />
            </SharedTooltipTrigger>
          ) : null}
        </div>
      </WorkspacePageHeader>
      {url && !mixedContent ? (
        <iframe
          key={reload}
          className="min-h-0 w-full flex-1 border-0"
          // oxlint-disable-next-line react/iframe-missing-sandbox -- boardUrl rejects T3's origin. The board needs its own origin for login and same-origin API calls.
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
          referrerPolicy="no-referrer"
          title={title}
          src={url}
        />
      ) : (
        <Empty>
          <KanbanIcon aria-hidden className="size-8 text-muted-foreground" />
          <EmptyHeader>
            <EmptyTitle>
              {mixedContent ? <T>Embedding this board requires HTTPS.</T> : <T>Set a board URL</T>}
            </EmptyTitle>
          </EmptyHeader>
          {url ? (
            <Button onClick={() => void openExternal(url).catch(console.error)}>{openLabel}</Button>
          ) : (
            <Button onClick={() => changeSettings(true)}>
              <T>Board settings</T>
            </Button>
          )}
        </Empty>
      )}
    </SidebarInset>
  );
}
