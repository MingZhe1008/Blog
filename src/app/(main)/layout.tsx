import { Header } from "@/components/header";
import { StarsCanvas } from "@/components/lazy-stars";
import { ClickParticles } from "@/components/click-particles";
import { SiteFooter } from "@/components/site-footer";
import { SectionTransition } from "@/components/section-transition";
// Next prefetches the route data but otherwise waits for section CSS on click.
import "@/components/cat-terminal/terminal.css";
import "./articles/archive.css";
import "./articles/[slug]/essay.css";
import "@/components/notes-overview.css";
import "@/components/desktop-notes.css";
import "./projects/projects.css";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="public-site">
      <StarsCanvas />
      <SectionTransition header={<Header />}>
        {children}
        <SiteFooter />
      </SectionTransition>
      <ClickParticles />
    </div>
  );
}
