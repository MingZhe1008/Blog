"use client";
import { useState } from "react";
import { Plus, Trash2, FolderKanban, PenLine } from "lucide-react";
import {
  Button,
  Dialog,
  Heading,
  Filters,
  Tags,
  Empty,
  Status,
  IconButton,
  useEnglish,
  useLibrary,
} from "./admin-ui";
import { AdminForm, FieldIssue } from "./admin-form";
import { CoverField } from "./image-upload-button";
import { AdminImagePreview } from "./admin-image-preview";
import { splitTags } from "@/lib/admin-fields";
import type { Project } from "@/lib/projects";
import { saveProject, deleteProject } from "@/server-actions/projects";

const blank = {
  title: "",
  description: "",
  coverImage: "",
  url: "",
  sourceUrl: "",
  tags: [] as string[],
  status: "持续更新",
  published: false,
};
const stages = ["持续更新", "开发中", "已完成", "已归档"];
export function AdminProjects({ projects }: { projects: Project[] }) {
  const en = useEnglish(),
    lib = useLibrary(),
    [editing, set] = useState<typeof blank & { id?: number }>(),
    [tags, change] = useState(""),
    [uploading, busy] = useState(false);
  const [remove, ask] = useState<Project>(),
    [pending, wait] = useState(false),
    [message, report] = useState("");
  const newLabel = en ? "New project" : "新增项目",
    editLabel = en ? "Edit project" : "编辑项目",
    shown = en ? "Visible" : "已展示",
    draft = en ? "Draft" : "草稿";
  const stage = (s: string) =>
    en ? (["Maintained", "Developing", "Completed", "Archived"][stages.indexOf(s)] ?? s) : s;
  const pool = projects.filter((p) => lib.matches(p.title, p.description, stage(p.status), ...p.tags));
  const live = pool.filter((p) => p.published).length;
  const rows = pool.filter((p) => !lib.filter || lib.filter === (p.published ? 2 : 1));
  function edit(p: typeof blank) {
    set(p);
    change(p.tags.join(", "));
    report("");
  }
  function input(name: "title" | "url" | "sourceUrl", label: string) {
    return (
      editing && (
        <label className="field">
          {label}{name === "title" && (en ? " (required)" : "（必填）")}
          <input
            name={name}
            aria-describedby={name !== "title" ? name + "-hint" : undefined}
            maxLength={name === "title" ? 200 : undefined}
            required={name === "title"}
            placeholder={name === "title" ? "" : "https://…"}
            value={editing[name]}
            onChange={(e) => set({ ...editing, [name]: e.target.value })}
          />
          {name !== "title" && <small id={name + "-hint"} className="field-hint">
            {name === "url" ? en ? "For your records. Not shown on the site." : "仅供管理台记录，前台不展示。"
              : en ? "Used by the public “View source” link." : "用于前台的“查看源码”入口。"}
          </small>}
          <FieldIssue name={name} />
        </label>
      )
    );
  }
  return (
    <>
      <Heading
        title={en ? "Projects" : "项目管理"}
        count={projects.length}
        unit={en ? "projects" : "个"}
        placeholder={en ? "Search projects or tags" : "搜索项目或标签"}
        lib={lib}
        action={
          <Button className="major" onPress={() => edit(blank)}>
            <Plus />
            {newLabel}
          </Button>
        }
      />
      <div className="ctl">
        <Filters
          lib={lib}
          counts={[pool.length, pool.length - live, live]}
          labels={[en ? "All" : "全部", draft, shown]}
        />
      </div>
      {message && <p role="status">{message}</p>}
      {!rows.length ? (
        <Empty lib={lib} message={en ? "No projects yet" : "暂无项目"} />
      ) : (
        <section className="glass feed">
          {rows.map((p) => (
            <article key={p.id} id={"project-" + p.id}>
              <div className="thumb">
                {p.coverImage ? <AdminImagePreview src={p.coverImage} alt={p.title} /> : <FolderKanban />}
              </div>
              <div className="body">
                <div className="line">
                  <h3>{p.title}</h3>
                  <span className="chip">{stage(p.status)}</span>
                </div>
                <p className="desc">{p.description}</p>
                <Tags tags={p.tags} />
              </div>
              <div className="tools">
                <Status live={p.published}>{p.published ? shown : draft}</Status>
                <button className="soft sm" onClick={() => edit(p)}>
                  <PenLine />
                  {en ? "Edit" : "编辑"}
                </button>
                <IconButton
                  label={(en ? "Delete " : "删除 ") + p.title}
                  className="icon red sm"
                  onClick={() => ask(p)}
                >
                  <Trash2 />
                </IconButton>
              </div>
            </article>
          ))}
        </section>
      )}
      {editing && (
        <AdminForm
          large
          title={editing.id ? editLabel : newLabel}
          uploading={uploading}
          changed={editing.coverImage !== (projects.find((p) => p.id === editing.id)?.coverImage ?? "")}
          save={en ? "Save project" : "保存项目"}
          close={() => set(undefined)}
          onSave={async () => {
            const result = await saveProject({ ...editing, tags: splitTags(tags) });
            if (result.field) {
              const messages = {
                title: en ? "Enter a project name of up to 200 characters." : "请填写项目名称，最多 200 个字符。",
                description: en ? "Enter a description of up to 5000 characters." : "请填写项目简介，最多 5000 个字符。",
                tags: en ? "Maximum 100 characters per tag." : "单个标签不能超过 100 个字符。",
                status: en ? "Check the project status." : "请检查项目状态。",
                published: en ? "Check the visibility setting." : "请检查项目展示设置。",
                id: en ? "Refresh the project list first." : "请刷新列表后重新选择项目。",
              };
              const error = result.field in messages ? messages[result.field as keyof typeof messages]
                : en ? "Use an HTTP(S) URL or a site path." : "请输入 http(s) 地址或以 / 开头的站内路径。";
              return { field: result.field, error };
            }
            if (result.error) return en ? "Save not confirmed. Check the list and your sign-in status." : result.error;
            report(en ? "Project saved." : "项目已保存。");
            set(undefined);
          }}
        >
          <div className="halves">
            {input("title", en ? "Project name" : "项目名称")}
            <label className="field">
              {en ? "Status" : "项目状态"}
              <select name="status" value={editing.status} onChange={(e) => set({ ...editing, status: e.target.value })}>
                {[...new Set([...stages, editing.status])].map((s) => (
                  <option key={s} value={s}>
                    {stage(s)}
                  </option>
                ))}
              </select>
              <FieldIssue name="status" />
            </label>
          </div>
          <label className="field">
            {en ? "Description (required)" : "项目简介（必填）"}
            <textarea
              name="description"
              required
              rows={3}
              maxLength={5000}
              value={editing.description}
              onChange={(e) => set({ ...editing, description: e.target.value })}
            />
            <FieldIssue name="description" />
          </label>
          <div className="halves">
            {input("url", en ? "Project URL" : "项目地址")}
            {input("sourceUrl", en ? "Source URL" : "源码地址")}
          </div>
          <label className="field">
            {en ? "Tags (comma-separated)" : "标签（逗号分隔）"}
            <input name="tags" value={tags} onChange={(e) => change(e.target.value)} />
            <FieldIssue name="tags" />
          </label>
          <CoverField
            value={editing.coverImage}
            onChange={(coverImage) => set((p) => p && { ...p, coverImage })}
            disabled={uploading}
            onBusyChange={busy}
          />
          <FieldIssue name="coverImage" />
          <label className="check switch">
            <input
              name="published"
              type="checkbox"
              checked={editing.published}
              onChange={(e) => set({ ...editing, published: e.target.checked })}
            />
            {en ? "Show on projects page" : "在项目页面展示"}
          </label>
          <FieldIssue name="published" />
        </AdminForm>
      )}
      {remove && (
        <Dialog title={en ? "Delete project?" : "确认删除项目？"} busy={pending} close={() => ask(undefined)}>
          <div className="form">
            <strong>{remove.title}</strong>
            <div className="tools form-actions">
              <button className="pill" disabled={pending} onClick={() => ask(undefined)}>
                {en ? "Cancel" : "取消"}
              </button>
              <button
                className="danger-full"
                disabled={pending}
                onClick={async () => {
                  if (pending) return;
                  wait(true);
                  try {
                    const r = await deleteProject(remove.id);
                    report(
                      r.error
                        ? en
                          ? "Could not delete. Refresh the list."
                          : r.error
                        : en
                          ? "Project deleted."
                          : "已删除项目。",
                    );
                  } catch {
                    report(en ? "Check the list before retrying." : "删除未确认，请刷新列表核对。");
                  } finally {
                    wait(false);
                    ask(undefined);
                  }
                }}
              >
                {pending ? "…" : en ? "Delete" : "删除"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
