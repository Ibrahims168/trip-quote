/** Keyboard shortcuts — one list shared by the shortcuts dialog and the Learning Center. */
export interface ShortcutGroup { title: string; rows: [string[], string][] }

/** "G then <key>" navigation — the one source for the key handler, sidebar tooltips and the shortcuts sheet. */
export const GO_TO: { key: string; href: string; label: string }[] = [
  { key: "h", href: "/dashboard/home", label: "AI Workspace" },
  { key: "o", href: "/dashboard", label: "Overview" },
  { key: "q", href: "/dashboard/quotes", label: "Quotations" },
  { key: "c", href: "/dashboard/customers", label: "Customers" },
  { key: "d", href: "/dashboard/calendar", label: "Calendar" },
  { key: "t", href: "/dashboard/tasks", label: "Tasks & follow-ups" },
  { key: "p", href: "/dashboard/packages", label: "Travel packages" },
  { key: "l", href: "/dashboard/library", label: "Library & templates" },
  { key: "e", href: "/dashboard/extensions", label: "Extensions" },
  { key: "a", href: "/dashboard/analytics", label: "Analytics" },
  { key: "s", href: "/dashboard/settings", label: "Branding & settings" },
];
/** "G Q"-style hint for a page, if it has a go-to shortcut. */
export const goHint = (href: string) => { const g = GO_TO.find((x) => x.href === href); return g ? `G ${g.key.toUpperCase()}` : undefined; };

export const shortcutGroups = (mod: string): ShortcutGroup[] => [
  { title: "General", rows: [[[mod, "K"], "Open command menu"], [["N"], "New quotation (new customer on Customers)"], [[mod, "J"], "TripQuote AI"], [[mod, "\\"], "Collapse or expand the sidebar"], [["?"], "Show keyboard shortcuts"]] },
  { title: "Go to", rows: GO_TO.map((g) => [["G", g.key.toUpperCase()], g.label] as [string[], string]) },
  { title: "On the Overview", rows: [[["P"], "Smart Paste"], [["A"], "Create with AI"], [["B"], "From a saved package"], [["U"], "Add customer"], [["M"], "Compare quotations"], [["I"], "Import a supplier offer"]] },
  { title: "In a quotation", rows: [[[mod, "S"], "Save"], [[mod, "Z"], "Undo"], [[mod, "Shift", "Z"], "Redo"], [[mod, "."], "Live preview"]] },
  { title: "Lists & forms", rows: [[["/"], "Search the current list (or the Home command box)"], [[mod, "S"], "Save settings"], [[mod, "Enter"], "Send a support reply"], [["Esc"], "Close a panel, dialog or tour"]] },
  { title: "During a tour", rows: [[["→"], "Next step"], [["←"], "Previous step"], [["Esc"], "Close the tour (resume it later)"]] },
];
