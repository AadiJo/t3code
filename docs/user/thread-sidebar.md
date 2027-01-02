# Working with threads

## Switch between Build and Chat

On web and desktop, **Build** lists threads that belong to a project and **Chat** lists threads
without one, ordered by date. Each tab reopens the thread you last had open in it, and its
corners count the threads with an approval (top left), a question (top right), a failure (bottom left)
or an unread finish (bottom right). **New chat** starts right away without a project. Choosing **Turn
into project** or **Move to project…** moves a chat to Build. To keep a chat in Build without giving it
a project, right-click it and choose **Move to Build**; **Move to Chat** puts it back. A group that
contains any Build thread stays whole in Build.

## Review desktop notifications

In the macOS and Windows desktop apps, turn on **Notification inbox** in **Settings → General →
Notifications** to show **Notifications** in the sidebar footer. Open it to review approvals,
questions, failed turns, and completed turns across connected environments. T3 Code shows alerts
in the app while it has focus, and as system notifications while it does not.
Completed turns do not show popups while T3 Code has focus. They still appear in
the notification menu and contribute to the thread's Done indicator while unread.

The Dock icon on macOS and the taskbar icon on Windows count every thread that finished or needs you,
even when finished turns show no alert. To hide the count, turn off **App icon badge** in **Settings → General → Notifications**. Open the
related thread or mark a notification as read to clear its unread state, remove its system
notification, and reduce that count. Marking a completed turn as read also clears the thread's
Done indicator. Settling or snoozing a thread marks its notifications as read. This does not
approve a request or answer a question. Resolved requests clear automatically. Dismissing an
alert does not mark it as read.

Notifications and read state are saved on this computer. T3 Code must be running and connected
to receive new alerts. Choose the alert and sound behavior in **Settings → General → Thread
notifications**. Allow notifications for T3 Code in macOS System Settings or Windows Settings.

To silence one thread's finished turns on all your computers, right-click it and choose **Mute**. Its
questions, approvals and failures still alert and count. Phone alerts are not affected.

## Start a thread

Choose **New thread** and a project. On web or desktop, Shift-click to use the current project. Mobile reuses the last project unless you turn off **Settings → General → Use last project**.

Threads in one checkout share files and a branch. Choose **New worktree** for isolation, or **New thread in this worktree** in the branch toolbar to share one. On web and desktop, Shift-click several models in a new Git thread to give each the same prompt in its own worktree.

Press `Cmd/Ctrl+Enter` to send and open another draft or, from an idle thread, advance to the next thread. Add Shift if that's already your send shortcut.

### Start without a project

Pick **No project** (`mod+alt+n` on web or desktop). **Turn into project** keeps the scratch folder in place. Use [Git actions](./source-control.md#show-git-actions) → **Initialize Git** for version control. Deleting the thread leaves its folder under `~/.t3/scratch`. Scratch threads aren't available inside a Git-managed T3 data directory.

## Move or repair a thread

Choose **Move to project…** on an idle thread. The conversation, its side chats and [subagents](./subagents.md), and its link follow you. Files stay behind. A side chat or subagent that is still working, or a subagent with its own worktree, blocks the move. [Moving between machines](./remote-access.md#continue-a-thread-on-another-machine) can transfer files too.

For a missing workspace, restore it and choose **Check again**, **Choose folder** for a worktree, or **Continue without project** for an empty folder. **Change project folder** affects every thread using that project folder.

## Find and organize work

- Search by title, branch, PR, project or message with `Cmd/Ctrl+K` or mobile thread search. Quote an exact phrase. Missing results? On web or desktop check **Projects → All environments** beside Search. Drag the left window edge to restore a hidden sidebar.
- **Copy reference** prefers the PR. Use **Copy link** (**Copy thread** on mobile) for the conversation or **Copy other → Thread ID** for scripts.
- Pin or drag threads to reorder them. On mobile use **Arrange threads**. **Settings → General → Working section** moves busy threads out of Active until they finish or need you. **Boring sidebar (group by project)** disables this and manual thread ordering.
- Enable **Settings → Labs → Thread groups** on each machine. From the thread menu choose **Add to group**, **Move to group** or **Remove from group** (long-press → **More** on mobile). Use the group menu to start a thread, edit or ungroup. Reopen a settled member to find a fully settled group. Joining an entirely snoozed group can snooze the new member too.

## Settle, snooze, and archive

Use the thread menu. On web and desktop, `mod+z` undoes a change while the notice is visible.

- **Snooze** until a preset time, **Custom…** or **Indefinitely**. Work continues. Input requests, errors and messages can wake it early. Expand **Snoozed** in the sidebar and choose **Wake thread**. Edit presets in **Settings → Threads → Snooze options**.
- **Settle** keeps the thread searchable. Reopen from **Settled** or send a message. Idle terminals close and [settle actions](./t3-json.md) can run. Check [worktree cleanup](./project-settings.md#storage-cleanup) before leaving uncommitted work.
- **Archive** removes it from search and blocks messages, including scheduled tasks. Restore in **Settings → Archive**.

On web and desktop, drag from **Settle**, **Un-settle** or **Wake** across several rows. Press `Esc` to cancel.

![Dragging down from one thread's Settle button selects the threads below it; releasing settles all of them and the Settled count goes up](./images/drag-to-settle.webp)

## Link a pull request

Open PRs matching the branch link automatically. Right-click a PR link on web or desktop to link or unlink it. By default, seven idle days or a merged or closed PR can settle a thread. Other open linked PRs prevent PR-based settlement. Active work and pending input block automatic settlement.

Change the rules in **Settings → Threads** or choose the thread title → **Auto-settle behavior → Never**. See [PR watching](./source-control.md#linked-pull-requests-and-watching).

## Resume after a usage limit

Choose **Resume** in an empty composer after reset. If the provider gives a reset time, choose **Resume at reset** or **Snooze until reset**. Set defaults in **Settings → Threads**. Choose **Cancel auto-resume** to stop retries.

- **Delegated work** can wait up to five minutes for a known quota reset. For longer waits, the parent receives the limit and reset time. Settling or archiving the parent prevents automatic retries of its local subagents. A **Resume at reset** choice on the child still applies. Cancel a task you’ve replaced so it stays stopped.
- **Workflow steps** follow the workflow’s retry policy. You can still choose **Resume at reset** on a specific step.

## Side chats

On web or desktop send `/side <question>` or `/btw <question>`, or select reply text and choose **Ask in side chat**. The side chat shares the parent's folder, permissions and starting context. Find it under **Side chats** in thread details or above the mobile composer. Choose **Add to chat** to bring back results. Deleting or archiving the parent also affects its side chats.

![The right panel, highlighted, open beside a thread. Its + button opens a new tab: Browser, Terminal, Files, Diff, Pull request, Linked items, Device, or Side chat](./images/right-panel.webp)

Side chats and [subagents](./subagents.md) open beside the thread. Cmd/Ctrl-click to open in the main view. Change the default in **Settings → Chat**. For a separate desktop window enable **Settings → Labs → Thread pop-out windows** and choose **Pop out into window** from the thread menu.
