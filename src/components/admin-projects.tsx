"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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
import { AdminForm, FormField } from "./admin-form";
import { CoverField } from "./image-upload-button";
import { AdminImagePreview } from "./admin-image-preview";
import { splitTags } from "@/lib/admin-fields";
import type { Project, ProjectInput } from "@/lib/projects";
import { saveProject, deleteProject } from "@/server-actions/projects";
import { isSessionExpired } from "@/lib/admin-session";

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
  const router = useRouter();
  const feedback = useTranslations("notes");
  const en = useEnglish(),
    lib = useLibrary(),
    [editing, set] = useState<ProjectInput>(),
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
  function edit(p: ProjectInput) {
    set(p);
    change(p.tags.join(", "));
    report("");
  }
  function input(name: "title" | "url" | "sourceUrl", label: string) {
    return (
      editing && (
        <label className="field">
          {label}
          <FormField
            name={name}
            maxLength={name === "title" ? 200 : undefined}
            required={name === "title"}
            placeholder={name === "title" ? "" : "https://…"}
            value={editing[name]}
            onValue={(value) => set({ ...editing, [name]: value })}
          />
        </label>
      )
    );
  }
  return (
    <>
      <Heading
        title={en ? "Projects" : "项目管理"}
        count={projects.length}
        unit="project"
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
            if (result.error === "unauthorized") return feedback("unauthorized");
            if (result.error === "conflict") return feedback("conflict");
            if (!("success" in result)) return en ? "Unable to save. Check the fields and sign-in status." : result.error;
            report(result.refreshPending ? feedback("refreshPending") : en ? "Project saved." : "项目已保存。");
            set(undefined);
            if (result.refreshPending) router.refresh();
          }}
        >
          <div className="halves">
            {input("title", en ? "Project name" : "项目名称")}
            <label className="field">
              {en ? "Status" : "项目状态"}
              <select value={editing.status} onChange={(e) => set({ ...editing, status: e.target.value })}>
                {[...new Set([...stages, editing.status])].map((s) => (
                  <option key={s} value={s}>
                    {stage(s)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            {en ? "Description" : "项目简介"}
            <FormField
              name="description"
              required
              rows={3}
              maxLength={5000}
              value={editing.description}
              onValue={(description) => set({ ...editing, description })}
            />
          </label>
          <div className="halves">
            {input("url", en ? "Project URL" : "项目地址")}
            {input("sourceUrl", en ? "Source URL" : "源码地址")}
          </div>
          <label className="field">
            {en ? "Tags (comma-separated)" : "标签（逗号分隔）"}
            <FormField name="tags" value={tags} onValue={change} />
          </label>
          <CoverField
            value={editing.coverImage}
            onChange={(coverImage) => set((p) => p && { ...p, coverImage })}
            disabled={uploading}
            onBusyChange={busy}
          />
          <label className="check switch">
            <input
              type="checkbox"
              checked={editing.published}
              onChange={(e) => set({ ...editing, published: e.target.checked })}
            />
            {en ? "Show on projects page" : "在项目页面展示"}
          </label>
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
                    const r = await deleteProject(remove.id, remove.version);
                    if (r.error === "unauthorized") return report(feedback("unauthorized"));
                    if (r.error === "conflict") {
                      report(en ? "Project changed or deleted. Check the list." : "项目已被修改或删除，请核对最新列表。");
                      router.refresh();
                      return;
                    }
                    if ("success" in r && r.refreshPending) router.refresh();
                    report(
                      r.error
                        ? en
                          ? "Could not delete. Refresh the list."
                          : r.error
                        : en
                          ? "Project deleted."
                          : "已删除项目。",
                    );
                  } catch (error) {
                    report(isSessionExpired(error) ? feedback("unauthorized")
                      : en ? "Check the list before retrying." : "删除未确认，请刷新列表核对。");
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
