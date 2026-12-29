import { Header } from "@/components/header";
import { StarsCanvas } from "@/components/star-background";
import { ClickParticles } from "@/components/click-particles";
import { SiteFooter } from "@/components/site-footer";
import { SectionTransition } from "@/components/section-transition";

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
