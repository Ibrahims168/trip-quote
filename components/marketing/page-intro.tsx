export function PageIntro({ eyebrow, title, body, children }: { eyebrow: string; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-16 pb-10 text-center sm:pt-20">
      <p className="text-[12px] font-semibold tracking-[0.16em] text-primary uppercase">{eyebrow}</p>
      <h1 className="mt-3 text-[2.4rem] leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-[3.2rem]"><span className="text-gradient-soft">{title}</span></h1>
      {body && <p className="mx-auto mt-4 max-w-xl text-[17px] leading-relaxed text-muted-foreground text-pretty">{body}</p>}
      {children}
    </div>
  );
}
