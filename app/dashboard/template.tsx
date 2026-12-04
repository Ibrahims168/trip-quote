/**
 * Page transition for every dashboard route: a short opacity fade (see
 * .tq-page in globals.css). Opacity only — fixed and sticky elements inside
 * pages never shift. Reduced motion: no animation.
 */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="tq-page">{children}</div>;
}
