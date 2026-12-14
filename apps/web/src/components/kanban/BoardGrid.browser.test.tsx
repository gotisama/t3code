import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import type { BoardItem } from "../../kanban";
import { ProjectPicker } from "../chat/ProjectFields";
import { BoardGrid, cardKey } from "./BoardGrid";
import { PullRequestSearchInput } from "../pullRequest/PullRequestListFilters";

const title = "核对新订单，保留原始记录和分仓数据，完成后附上验收结果";
const draft: BoardItem = {
  project: null,
  thread: {
    id: ThreadId.make("sample-draft"),
    environmentId: EnvironmentId.make("sample-env"),
    projectId: ProjectId.make("a-project-with-a-very-long-name"),
    title,
    updatedAt: "2026-01-01T08:00:00.000Z",
    modelSelection: { model: "a-long-model-name" },
    source: { latestRunId: null },
  } as BoardItem["thread"],
};

function grid(onOpen: (key: string) => void, multiProject = false) {
  return (
    <BoardGrid
      items={[draft]}
      filter="all"
      onFilter={vi.fn()}
      onOpen={onOpen}
      search={
        <PullRequestSearchInput
          touch
          label="Search"
          placeholder="Search"
          value=""
          onChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      }
      projectFilter={
        multiProject ? (
          <ProjectPicker projects={[]} selected={null} allowAll onPick={vi.fn()} disabled={false} />
        ) : null
      }
    />
  );
}

it.each([320, 390, 412])(
  "keeps the task and its controls inside a %i px workspace",
  async (width) => {
    await page.viewport(width, 720);
    const container = document.createElement("div");
    container.className = "@container/board";
    container.style.width = width + "px";
    const open = vi.fn();
    await using screen = await render(grid(open), { container, locale: "zh" });
    await expect.element(screen.getByText("待办", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("执行中", { exact: true })).not.toBeVisible();
    expect(container.scrollWidth).toBe(container.clientWidth);
    const search = screen.getByRole("searchbox", { name: "Search" });
    await userEvent.fill(search, "按项目名称查询任务");
    await userEvent.click(screen.getByRole("button", { name: "清除搜索" }));
    await expect.element(search).toHaveValue("");
    await expect.element(search).toHaveFocus();
    expect(open).not.toHaveBeenCalled();
    const row = screen.getByRole("button", { name: /核对新订单/ });
    await userEvent.click(row);
    expect(open).toHaveBeenCalledExactlyOnceWith(cardKey(draft.thread));
    await screen.rerender(grid(open, true));
    const filter = screen
      .getByRole("button", { name: "任务筛选" })
      .element()
      .getBoundingClientRect();
    const project = screen
      .getByRole("button", { name: "选择项目" })
      .element()
      .getBoundingClientRect();
    expect(
      Math.abs(filter.top + filter.height / 2 - project.top - project.height / 2),
    ).toBeLessThan(1);
    expect(project.right).toBeLessThanOrEqual(container.getBoundingClientRect().right + 1);
    await userEvent.click(screen.getByRole("button", { name: "任务筛选" }));
    await userEvent.click(page.getByRole("menuitemradio", { name: /待办/ }));
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  },
);

it("retains all workflow columns when there is room", async () => {
  await page.viewport(1300, 800);
  const container = document.createElement("div");
  container.className = "@container/board";
  container.style.width = "1300px";
  await using screen = await render(grid(vi.fn()), { container });
  await expect.element(screen.getByText("No active tasks")).toBeVisible();
  await expect.element(screen.getByText("Nothing to review")).toBeVisible();
  expect(container.scrollWidth).toBe(container.clientWidth);
});
