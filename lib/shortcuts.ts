/** Keyboard shortcuts — one list shared by the shortcuts dialog and the Learning Center. */
export interface ShortcutGroup { title: string; rows: [string[], string][] }

export const shortcutGroups = (mod: string): ShortcutGroup[] => [
  { title: "General", rows: [[[mod, "K"], "Open command menu"], [["N"], "New quotation (new customer on Customers)"], [[mod, "J"], "TripQuote AI"], [[mod, "\\"], "Collapse or expand the sidebar"], [["?"], "Show keyboard shortcuts"]] },
  { title: "Go to", rows: [[["G", "H"], "Home"], [["G", "O"], "Overview"], [["G", "Q"], "Quotations"], [["G", "C"], "Customers"], [["G", "L"], "Library"], [["G", "S"], "Branding & settings"]] },
  { title: "On the Overview", rows: [[["P"], "Smart Paste"], [["A"], "Create with AI"], [["B"], "From a saved package"], [["U"], "Add customer"], [["M"], "Compare quotations"], [["I"], "Import a supplier offer"]] },
  { title: "In a quotation", rows: [[[mod, "S"], "Save"], [[mod, "Z"], "Undo"], [[mod, "Shift", "Z"], "Redo"], [[mod, "."], "Live preview"]] },
  { title: "Lists & forms", rows: [[["/"], "Search the current list (or the Home command box)"], [[mod, "S"], "Save settings"], [[mod, "Enter"], "Send a support reply"], [["Esc"], "Close a panel, dialog or tour"]] },
  { title: "During a tour", rows: [[["→"], "Next step"], [["←"], "Previous step"], [["Esc"], "Close the tour (resume it later)"]] },
];
