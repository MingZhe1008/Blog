import { Header } from "@/components/header";
import { StarsCanvas } from "@/components/star-background";
import { ClickParticles } from "@/components/click-particles";
import { SiteFooter } from "@/components/site-footer";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="public-site">
      <StarsCanvas />
      <Header />
      <div className="public-site__content">{children}<SiteFooter /></div>
      <ClickParticles />
    </div>
  );
}
