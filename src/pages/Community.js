// Community (development note §7): feed & groups, course discussions, the question-and-answer workflow (unanswered /
// mark as answered) and moderation (pin, close, reported content). One thread renders in the lesson, the course and here.
import { h, pluralize } from "../lib/dom.js";
import { bus } from "../lib/events.js";
import { icon as ico } from "../lib/icons.js";
import { Button } from "../components/Button.js";
import { Tabs } from "../components/Tabs.js";
import { SearchInput, Field, Input, Textarea } from "../components/Form.js";
import { PageHeader, Card } from "../components/Card.js";
import { Badge } from "../components/Badge.js";
import { EmptyState, withLoading } from "../components/States.js";
import { Composer, PostCard } from "../components/Post.js";
import { toast, openModal } from "../components/Overlay.js";
import { listPosts, groups, toggleMembership, hasExpertAnswer, isUnanswered, openReports, dismissReports, toggleClosed, postById, createGroup } from "../services/community.js";
import { getCourse, courseTitle } from "../services/courses.js";
import { timeAgo } from "../lib/dom.js";
import { isBackendOnline } from "../lib/store.js";

export function CommunityPage(ctx) {
  const user = ctx.user;
  const canModerate = user.role !== "learner";
  const isAdmin = user.role === "admin";
  const VIEWS = { unanswered: canModerate ? "unanswered" : "mine", reported: canModerate ? "reported" : "all", mine: "mine" };
  let tab = VIEWS[ctx.query.view] || "all", groupId = null, q = "";
  let courseId = ctx.query.course && getCourse(ctx.query.course) ? ctx.query.course : null;
  const focusPost = ctx.query.post || null;
  const feed = h("div", { class: "stack" });
  const side = h("div", { class: "stack" });
  const tabHost = h("div", { style: "min-width:0;max-width:100%" }); // lets the tab strip scroll sideways on phones

  function drawFeed() {
    if (tab === "reported") return drawReported();
    let posts = listPosts({ groupId, courseId, q, kind: tab === "questions" || tab === "unanswered" || tab === "mine" ? "question" : tab === "discussions" ? "discussion" : undefined, pinnedOnly: tab === "pinned" });
    if (tab === "unanswered") posts = posts.filter(isUnanswered);
    if (tab === "mine") posts = posts.filter((p) => p.authorId === user.id);
    const course = courseId && getCourse(courseId);
    feed.replaceChildren(
      course && h("div", { class: "callout tip row-between wrap", "data-course-discussion": courseId }, [h("span", { class: "row-sm" }, [ico("book", 18), h("span", {}, ["Course discussion: ", h("strong", {}, courseTitle(course))])]), Button({ label: "Show all conversations", size: "sm", variant: "ghost", onClick: () => { courseId = null; drawFeed(); } })]),
      Composer({ user, groupId, courseId, onPosted: () => { drawFeed(); drawSide(); }, defaultKind: tab === "questions" || tab === "unanswered" || tab === "mine" ? "question" : "discussion" }),
      ...(posts.length ? posts.map((p) => PostCard({ post: p, user, open: p.id === focusPost, canPin: canModerate, onChange: () => { drawSide(); } })) : [Card(EmptyState({ icon: "message", title: q ? "No conversations match your search" : "No conversations here yet", description: q ? "Try different words." : "Be the first to start one." }))])
    );
    if (focusPost) feed.querySelector(`#post-${focusPost}`)?.scrollIntoView({ block: "center" });
  }

  // Moderators: reported posts (shared on the server), with Keep / Close actions. Reporter identities stay private.
  let reportSeq = 0;
  async function drawReported() {
    const mine = ++reportSeq;
    feed.replaceChildren(Card(h("p", { class: "small muted" }, "Loading reported content…")));
    if (!isBackendOnline()) { feed.replaceChildren(Card(EmptyState({ icon: "flag", title: "Reported content needs the server", description: "Reports are shared with your academy's moderators on the server. Connect to review them." }))); return; }
    let rows;
    try { rows = await openReports(); } catch (err) { if (mine === reportSeq) feed.replaceChildren(Card(EmptyState({ icon: "alert", title: "Couldn't load reports", description: err.message }))); return; }
    if (mine !== reportSeq || tab !== "reported") return;
    const items = rows.map((r) => ({ r, p: postById(r.postId) })).filter((x) => x.p);
    feed.replaceChildren(...(items.length ? items.map(({ r, p }) => h("div", { class: "stack-sm", "data-reported": p.id }, [
      h("div", { class: "callout warning row-between wrap" }, [
        h("div", {}, [h("strong", {}, `Reported ${r.count === 1 ? "once" : `${r.count} times`}`), r.lastAt && h("span", { class: "small muted" }, ` · last ${timeAgo(new Date(r.lastAt).getTime())}`), r.reasons?.length ? h("div", { class: "small" }, r.reasons.map((x) => `“${x}”`).join(" · ")) : null]),
        h("div", { class: "row-sm" }, [
          Button({ label: "Keep post", size: "sm", onClick: async () => { try { await dismissReports(p.id); toast("Reports cleared"); drawReported(); } catch (err) { toast(err.message, { type: "error" }); } } }),
          !p.closed && Button({ label: "Close thread", size: "sm", variant: "danger", onClick: async () => { toggleClosed(p.id); try { await dismissReports(p.id); } catch {} toast("Thread closed"); drawReported(); } }),
        ]),
      ]),
      PostCard({ post: p, user, canPin: canModerate, onChange: () => drawSide() }),
    ])) : [Card(EmptyState({ icon: "check-circle", title: "Nothing reported", description: "Posts members report for review appear here." }))]));
  }

  function groupDialog() {
    const name = Input({ placeholder: "e.g. Sales Academy", "aria-label": "Group name", maxlength: "160" });
    const desc = Textarea({ rows: 3, placeholder: "Who is this group for, and what is it about?", "aria-label": "Description" });
    openModal({
      title: "Create Community Group", size: "sm",
      content: h("div", { class: "stack" }, [
        Field({ label: "Group name", control: name }), Field({ label: "Description", control: desc }),
        h("p", { class: "small muted" }, [h("strong", {}, "Audience: "), "everyone in your academy can see and join this group. Course discussions stay in their course and are only visible to people with access to it."]),
      ]),
      footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Create group", variant: "primary", onClick: async (e) => {
        if (name.value.trim().length < 2) { name.setAttribute("aria-invalid", "true"); name.focus(); return; }
        e.currentTarget.disabled = true;
        try { await createGroup({ name: name.value.trim(), description: desc.value.trim() }); close(); toast("Group created"); drawSide(); }
        catch (err) { toast(err.message || "Couldn't create the group.", { type: "error" }); e.currentTarget.disabled = false; }
      } })],
    });
  }

  function drawSide() {
    const all = listPosts();
    side.replaceChildren(
      Card(h("div", { class: "stack-sm" }, [
        h("button", { class: "group-item", type: "button", "aria-pressed": String(!groupId), onclick: () => { groupId = null; drawFeed(); drawSide(); } }, [h("span", { class: "group-dot", style: "background:var(--c-text)" }, ico("grid", 16)), h("span", { class: "grow" }, "All conversations"), h("span", { class: "xs muted" }, all.length)]),
        h("div", { class: "eyebrow", style: "margin:10px 12px 2px" }, "Groups"),
        ...groups().map((g) => {
          const joined = g.members.includes(user.id);
          return h("div", { class: "row-sm" }, [
            h("button", { class: "group-item grow", type: "button", "aria-pressed": String(groupId === g.id), onclick: () => { groupId = g.id; drawFeed(); drawSide(); } }, [h("span", { class: "group-dot", style: `background:hsl(${g.hue} 55% 45%)` }, g.name[0]), h("span", { class: "grow" }, [g.name, h("span", { class: "xs muted", style: "display:block;font-weight:400" }, pluralize(g.members.length, "member"))])]),
            Button({ icon: joined ? "check" : "plus", size: "sm", variant: joined ? "soft" : "ghost", title: joined ? `Leave ${g.name}` : `Join ${g.name}`, onClick: () => { toggleMembership(g.id, user.id); toast(joined ? `Left ${g.name}` : `Joined ${g.name}`, { type: "info" }); drawSide(); } }),
          ]);
        }),
      ]), { pad: true }),
      isAdmin && Button({ label: "Create Community Group", icon: "plus", variant: "primary", onClick: groupDialog, attrs: { "data-create-group": "" } }),
      Card(h("div", { class: "stack-sm" }, [h("div", { class: "row-sm strong small" }, [ico("bulb", 18), "Ask a question"]), h("p", { class: "small muted" }, "Choose “Question for an expert” when posting — your instructor is notified, and the question is marked answered once it's resolved."), h("div", { class: "small" }, `${listPosts({ kind: "question" }).filter(isUnanswered).length} unanswered questions`)]))
    );
  }

  const tabs = [{ id: "all", label: "Feed" }, { id: "discussions", label: "Discussions" }, { id: "questions", label: "Questions" },
    ...(canModerate ? [{ id: "unanswered", label: "Unanswered" }, { id: "reported", label: "Reported" }] : [{ id: "mine", label: "My Questions" }]), { id: "pinned", label: "Pinned" }];
  tabHost.appendChild(Tabs({ tabs, active: tab, onChange: (t) => { tab = t; drawFeed(); }, label: "Community filters" }));

  const el = h("div", { class: "stack-lg" }, [
    PageHeader({ title: "Community", sub: canModerate ? "Academy groups, course discussions and learner questions in one place." : "Ask questions, join your academy's groups and learn together." }),
    h("div", { class: "community" }, [
      side,
      h("div", { class: "stack" }, [h("div", { class: "row-between wrap" }, [tabHost, h("div", { style: "width:min(260px,100%)" }, SearchInput({ placeholder: "Search conversations", onInput: (v) => { q = v; drawFeed(); } }))]), feed]),
    ]),
  ]);
  drawSide();
  const stop = withLoading(feed, () => { drawFeed(); return [...feed.childNodes]; }, { delay: 180, skeleton: () => h("div", { class: "stack" }, [1, 2].map(() => h("div", { class: "skeleton", style: "height:150px" }))) });
  // Live updates from other users — skipped while this person is typing so an open draft is never discarded.
  ["data:posts", "data:groups"].forEach((ev) => bus.on(ev, () => {
    if (!feed.isConnected) return;
    const a = document.activeElement;
    if (a && el.contains(a) && (a.isContentEditable || a.value)) return;
    drawFeed(); drawSide();
  }));
  if (isAdmin && ctx.query.newGroup) setTimeout(groupDialog, 50);
  return { title: "Community", crumbs: [{ label: "Community" }], el, destroy: stop };
}
