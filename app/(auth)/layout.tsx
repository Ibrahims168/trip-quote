import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { SafeImage } from "@/components/safe-image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-6 sm:px-12">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>
        <main id="main-content" tabIndex={-1} className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</main>
      </div>
      <aside className="relative hidden overflow-hidden bg-[#0b1b33] lg:block">
        <SafeImage
          src="https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=1600&q=80"
          alt=""
          className="absolute inset-0 h-full w-full opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b1b33] via-[#0b1b33]/40 to-transparent" />
        <div className="absolute bottom-0 p-12 text-white">
          <p className="font-display text-3xl leading-snug">
            “Our clients used to wait a day for a PDF. Now they get a beautiful proposal before they hang up the phone.”
          </p>
          <p className="mt-4 text-sm text-white/70">Travel agency owner · London</p>
        </div>
      </aside>
    </div>
  );
}
