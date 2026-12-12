import { ProjectId, ProviderInstanceId, type MessengerBot } from "@t3tools/contracts";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import { Composer, type Composition, type RoomDraft } from "./Composer";

const team: MessengerBot[] = ["Nova", "Pico", "知微"].map((name, i) => ({
  id: name,
  name,
  avatar: i,
  projectId: ProjectId.make("here"),
  role: "Review",
  version: 1,
  modelSelection: { instanceId: ProviderInstanceId.make("test"), model: "test" },
  concurrency: 1,
}));

function Form({
  initial,
  dm,
  post,
}: {
  initial?: RoomDraft;
  dm?: boolean;
  post: (content: Composition, recipients: string[]) => boolean;
}) {
  const [draft, setDraft] = useState<RoomDraft>(initial ?? { version: 1, text: "" });
  return (
    <Composer
      name={dm ? "Nova" : "Group"}
      members={dm ? team.slice(0, 1) : team}
      colleagues={dm ? team.slice(1) : []}
      disabled={false}
      draft={draft}
      setDraft={setDraft}
      version={1}
      submit={(content) =>
        Promise.resolve(post(content, draft.consultants?.map((c) => c.botId) ?? []))
      }
    />
  );
}

it("picks an exact mention by keyboard and doesn't send until asked", async () => {
  const post = vi.fn(() => true);
  await using form = await render(<Form post={post} />);
  const input = form.getByRole("textbox");
  await userEvent.fill(input, "@Pi");
  await expect.element(form.getByRole("option")).toHaveLength(1);
  await userEvent.keyboard("{Enter}");
  await expect.element(input).toHaveValue("@Pico ");
  await userEvent.fill(input, "＠所");
  await userEvent.keyboard("{Enter}");
  await expect.element(input).toHaveValue("@所有人 ");
  expect(post).not.toHaveBeenCalled();
  await userEvent.fill(input, "@Pico find, @知微 review");
  await userEvent.click(form.getByRole("button", { name: "Follow mention order" }));
  await expect.element(form.getByText("Pico → 知微")).toBeVisible();
  await userEvent.click(form.getByRole("button", { name: "Send" }));
  expect(post).toHaveBeenCalledWith(
    { text: "@Pico find, @知微 review", images: [], ordered: true },
    [],
  );
  await expect.element(input).toHaveValue("");
  await userEvent.fill(input, "`@Pico` ask @知微 only");
  await expect
    .element(form.getByRole("button", { name: "Follow mention order" }))
    .not.toBeInTheDocument();
});

it("keeps a failed draft and clears the private invitation after success", async () => {
  const post = vi.fn(() => true).mockReturnValueOnce(false);
  await using form = await render(<Form dm post={post} />);
  const input = form.getByRole("textbox");
  const send = form.getByRole("button", { name: "Send" });
  await userEvent.fill(input, "Read this only");
  await userEvent.click(form.getByRole("button", { name: "Ask teammates" }));
  await userEvent.click(page.getByRole("button", { name: /知微/ }));
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await userEvent.click(send);
  await expect.element(input).toHaveValue("Read this only");
  await expect.element(form.getByRole("button", { name: "Cancel invitation" })).toBeVisible();
  await userEvent.click(send);
  await expect.element(input).toHaveValue("");
  await expect
    .element(form.getByRole("button", { name: "Cancel invitation" }))
    .not.toBeInTheDocument();
  await userEvent.fill(input, "For you");
  await userEvent.click(send);
  expect(post).toHaveBeenNthCalledWith(2, { text: "Read this only", images: [] }, ["知微"]);
  expect(post).toHaveBeenLastCalledWith({ text: "For you", images: [] }, []);
});

it("requires review when an invited profile changes and keeps only the message on review", async () => {
  const post = vi.fn(() => true);
  await using form = await render(
    <Form
      dm
      initial={{
        version: 1,
        text: "draft",
        coordinate: true,
        consultants: [{ botId: "Pico", version: 2 }],
      }}
      post={post}
    />,
  );
  const send = form.getByRole("button", { name: "Send" });
  await expect.element(send).toBeDisabled();
  await userEvent.click(form.getByRole("button", { name: "Keep draft" }));
  await expect.element(send).toBeEnabled();
  await userEvent.click(send);
  expect(post).toHaveBeenCalledWith({ text: "draft", images: [] }, []);
});
