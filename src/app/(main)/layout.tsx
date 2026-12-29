import { Header } from "@/components/header";
import { StarsCanvas } from "@/components/lazy-stars";
import { ClickParticles } from "@/components/click-particles";
import { SiteFooter } from "@/components/site-footer";
import { SectionTransition } from "@/components/section-transition";
import "./public.css";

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
