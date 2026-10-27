import type { ReactNode } from "react";

export function PublicShell({ title, children }: { title: string; children: ReactNode }) {
  return <div className="min-h-screen bg-background"><header className="border-b bg-card"><div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4"><img src="/logo.png" alt="" className="h-10 w-10 rounded-full object-contain" /><div><h1 className="text-xl font-semibold">{title}</h1><p className="text-sm text-muted-foreground">Pousada Vale do Sol</p></div></div></header><main className="mx-auto max-w-2xl px-4 py-6">{children}</main></div>;
}
