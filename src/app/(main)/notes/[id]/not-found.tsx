"use client";

import Link from "next/link";
import { useLocale } from "next-intl";

export default function MissingNote() {
  const en = useLocale() === "en";
  return <Link href="/notes">{en ? "All notes" : "全部笔记"}</Link>;
}
