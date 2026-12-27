"use client";

import { notFound } from "next/navigation";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useWindowsNotes } from "@/components/desktop-notes";

export default function MissingNote() {
  const desktop = useWindowsNotes();
  const en = useLocale() === "en";
  if (desktop === false) notFound();
  return <Link href="/notes">{en ? "All notes" : "全部笔记"}</Link>;
}
