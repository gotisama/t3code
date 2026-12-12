# Chat with assistants

This build adds **Messages** to the desktop and web clients. Pick a project, choose an assistant, then type a question or paste an image. The suggestions fill in a draft. Nothing runs until you send it. If the project has no model available, open **Settings → Agent providers** and connect one first.

Each assistant has a name, role, model and concurrency limit. An assistant can work in more than one conversation up to that limit. Messages for the same assistant in the same conversation wait their turn. You can change the assistant's settings when it is idle.

## Choose who replies

- A direct chat goes to the named assistant. Use **Ask teammates** to request independent advice or let the contact assign parts of your request. Review the names before sending. Guests receive this message, its images and any assignment. The app leaves earlier direct messages out of their prompts. The invitation ends with this request.
- A group has two to six assistants in one project. Write normally and its first responder can answer, involve teammates and bring the results together. Choose a different first responder in the group details.
- Type `@` and pick a name to address someone directly. Mention several assistants for independent answers, or choose **Follow mention order** to pass each answer to the next person. If a required answer is missing, dependent steps are skipped. Use `@everyone` for the entire group.
- To follow up with a particular group member, reply to that person's message. Explicit mentions take priority. The group history stays available to the other members.

## Follow the work

**Assistant activity** puts requests for your input first. Open an entry to see the original message and its replies, then continue there. You can also open this view from an older message. **Stop** applies to the work launched by that message. It cannot undo changes already made.

You can answer ordinary questions in place. Follow the private link for sign-in or a sensitive request. Keep passwords and tokens out of messages.

To inspect the work, open the underlying session from a reply. These sessions normally stay out of the thread sidebar. Sending a message leaves the **Task board** unchanged. Use the board for tasks that need a separate review and acceptance step.

## What is shared

A direct chat selects who answers. Access still follows the T3 environment's permissions. Anyone with read access to that environment can read the conversations. All assistants in the project can work in the same project folder. Give parallel edits separate targets, or use the ordered option for related work. Each model turn can consume provider quota.
