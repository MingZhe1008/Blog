import { LoginForm } from "./login-form";
import "../admin/admin.css";
export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/admin" } = await searchParams;
  return <LoginForm next={next} />;
}
