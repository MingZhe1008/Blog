"use client";
import { useCallback, useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useLocale } from "next-intl";

export function useSidebarPreference(storageKey: string, initiallyCollapsed: boolean) {
  const [collapsed,setCollapsed] = useState(initiallyCollapsed);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      setCollapsed(saved === null ? initiallyCollapsed : saved === "collapsed");
    } catch {}
  }, [storageKey, initiallyCollapsed]);
  const change = useCallback((next: boolean) => {
    setCollapsed(next);
    try { sessionStorage.setItem(storageKey, next ? "collapsed" : "open"); } catch {}
  }, [storageKey]);
  return { collapsed, change };
}

export function useSidebarState(storageKey: string) {
  const { collapsed, change } = useSidebarPreference(storageKey, false);
  return { collapsed, toggle: () => change(!collapsed) };
}
export function SidebarToggle({collapsed,onClick,controls,label}: {collapsed:boolean;onClick:()=>void;controls:string;label:string}) {
  const en = useLocale()==="en";
  const text = `${collapsed ? (en ? "Show" : "展开") : (en ? "Hide" : "隐藏")} ${label}`;
  return <button type="button" className="sidebar-toggle" onClick={onClick} aria-controls={controls} aria-expanded={!collapsed} aria-label={text} title={text}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button>;
}
