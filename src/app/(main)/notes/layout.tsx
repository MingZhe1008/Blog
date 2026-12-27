import { getNotes } from "@/lib/notes";
import { NotesWorkspace } from "@/components/notes-workspace";

export const dynamic = "force-dynamic";

export default async function NotesLayout({ children }: { children: React.ReactNode }) {
  return <NotesWorkspace notes={await getNotes()}>{children}</NotesWorkspace>;
}
